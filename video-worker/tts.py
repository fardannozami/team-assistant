#!/usr/bin/env python3
"""Indonesian voiceover for a reel, with word timings for synced captions.

    python3 tts.py narration.txt            # writes voice.mp3, words.json and sentences.json in the cwd

words.json is a list of {"text", "start", "end"} in seconds, one entry per spoken word (captions);
sentences.json is the same per sentence (scenes and illustrations).

Gemini reports no word timings, so its audio is listened to with Whisper (faster-whisper in .venv, on
this machine, no key) and what it hears is matched to the script. Guessing the timings from word
lengths was up to 1.5 s off, which showed as captions and pictures out of step with the voice.

The provider comes from the worker (the workspace's choice in Naya), through the environment:
  NAYA_TTS_PROVIDER  edge (Microsoft Edge's online voices: free, no key) | gemini | google | elevenlabs
  NAYA_TTS_VOICE     female | male
  NAYA_TTS_KEY       the workspace's API key for gemini (its AI settings' key), google or elevenlabs
Only the standard library is used, except edge-tts for Edge: installed in the system Python or in
.venv next to this file (python3 -m venv .venv && .venv/bin/pip install edge-tts faster-whisper),
which this script then switches to, and faster-whisper for Gemini.
"""
from __future__ import annotations

import asyncio
import base64
import difflib
import tempfile
import json
import os
import re
import subprocess
import sys
import urllib.error
import urllib.request
from pathlib import Path
from xml.sax.saxutils import escape

VOICES = {
    "edge": {"female": "id-ID-GadisNeural", "male": "id-ID-ArdiNeural"},
    # Gemini's prebuilt voices speak any language the text is in.
    "gemini": {"female": "Kore", "male": "Puck"},
    "google": {"female": "id-ID-Wavenet-A", "male": "id-ID-Wavenet-B"},
    # ElevenLabs premade voices (available on every plan); eleven_multilingual_v2 speaks Indonesian.
    "elevenlabs": {"female": "EXAVITQu4vr4xnSDxMaL", "male": "JBFqnCBsd6RMkjVDRZzb"},
}
ELEVENLABS_MODEL = "eleven_multilingual_v2"
GEMINI_MODEL = os.environ.get("NAYA_GEMINI_TTS_MODEL", "gemini-3.8-flash-tts")
# Read as direction, not spoken.
GEMINI_STYLE = "Bacakan dengan santai, hangat, dan bersemangat, seperti kreator konten Instagram Reels:"
VENV_PYTHON = Path(__file__).resolve().parent / ".venv" / "bin" / "python"
WHISPER_MODEL = os.environ.get("NAYA_WHISPER_MODEL", "small")
HEAR_TIMEOUT = 300                    # seconds; the first run also downloads the model
MIN_MATCH = 0.5                       # fewer script words heard than this: the match is not to be trusted
MIN_SECONDS = 0.3                     # shorter than this is no voiceover, whatever the provider said

Word = dict  # {"text": str, "start": float, "end": float}


def fail(msg: str) -> None:
    print(f"tts.py: {msg}", file=sys.stderr)
    sys.exit(1)


def post_json(url: str, body: dict, headers: dict) -> dict:
    req = urllib.request.Request(url, data=json.dumps(body).encode(), method="POST", headers={"content-type": "application/json", **headers})
    try:
        with urllib.request.urlopen(req, timeout=120) as res:
            return json.loads(res.read())
    except urllib.error.HTTPError as e:
        fail(f"{url.split('?')[0]}: HTTP {e.code} {e.read()[:400].decode(errors='replace')}")
    except urllib.error.URLError as e:
        fail(f"{url.split('?')[0]}: {e.reason}")
    raise AssertionError  # unreachable


def duration(audio: Path) -> float:
    p = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "default=nw=1:nk=1", str(audio)],
                       capture_output=True, text=True, timeout=60)
    try:  # ffprobe prints "N/A" (or nothing) for a file it cannot time
        return max(0.0, float(p.stdout.strip().splitlines()[0]))
    except (ValueError, IndexError):
        return 0.0


def edge(text: str, gender: str, out: Path) -> list[Word]:
    try:
        import edge_tts
    except ImportError:
        if VENV_PYTHON.is_file() and Path(sys.prefix).resolve() != VENV_PYTHON.parent.parent.resolve():  # not in it yet
            os.execv(VENV_PYTHON, [str(VENV_PYTHON), *sys.argv])
        fail("edge-tts is not installed on the server (see video-worker/README.md).")

    async def run() -> list[Word]:
        try:  # edge-tts 7+ reports sentences unless asked for words
            communicate = edge_tts.Communicate(text, VOICES["edge"][gender], boundary="WordBoundary")
        except TypeError:
            communicate = edge_tts.Communicate(text, VOICES["edge"][gender])
        audio = bytearray()
        words: list[Word] = []
        async for chunk in communicate.stream():
            if chunk["type"] == "audio":
                audio += chunk["data"]
            elif chunk["type"] == "WordBoundary":  # offset and duration in 100 ns units
                start = chunk["offset"] / 1e7
                words.append({"text": chunk["text"], "start": round(start, 3), "end": round(start + chunk["duration"] / 1e7, 3)})
        if not audio:
            fail("Edge TTS returned no audio.")
        out.write_bytes(audio)
        return words

    return asyncio.run(run())


def google(text: str, gender: str, key: str, out: Path) -> list[Word]:
    # A mark before every word: v1beta1 reports when each mark is reached, i.e. when each word starts.
    tokens = text.split()
    ssml = "<speak>" + " ".join(f'<mark name="{i}"/>{escape(token)}' for i, token in enumerate(tokens)) + "</speak>"
    data = post_json("https://texttospeech.googleapis.com/v1beta1/text:synthesize", {
        "input": {"ssml": ssml},
        "voice": {"languageCode": "id-ID", "name": VOICES["google"][gender]},
        "audioConfig": {"audioEncoding": "MP3"},
        "enableTimePointing": ["SSML_MARK"],
    }, {"x-goog-api-key": key})
    out.write_bytes(base64.b64decode(data["audioContent"]))
    starts = {int(point["markName"]): float(point.get("timeSeconds", 0)) for point in data.get("timepoints", [])}
    end_of_audio = duration(out)
    words: list[Word] = []
    for i, token in enumerate(tokens):
        if i not in starts:
            continue
        following = [starts[j] for j in range(i + 1, len(tokens)) if j in starts]
        words.append({"text": token, "start": round(starts[i], 3), "end": round(following[0] if following else end_of_audio, 3)})
    return words


def to_mp3(raw: bytes, mime: str, out: Path) -> None:
    """Gemini's audio (a WAV, or bare 16-bit PCM) to MP3. A WAV goes through ffmpeg as a file so the
    chunks after its audio (C2PA provenance data) are never read as sound."""
    rate = re.search(r"rate=(\d+)", mime)
    raw_pcm = not raw.startswith(b"RIFF")
    with tempfile.NamedTemporaryFile(suffix=".pcm" if raw_pcm else ".wav") as src:
        src.write(raw)
        src.flush()
        source = ["-f", "s16le", "-ar", rate.group(1) if rate else "24000", "-ac", "1"] if raw_pcm else []
        p = subprocess.run(["ffmpeg", "-v", "error", "-y", *source, "-i", src.name, "-b:a", "128k", str(out)], capture_output=True, text=True, timeout=120)
    if p.returncode != 0:
        fail(f"ffmpeg could not convert Gemini's audio: {p.stderr.strip()[-300:]}")


def silences(audio: Path) -> list[tuple[float, float]]:
    """The pauses in the voice, as (start, end)."""
    p = subprocess.run(["ffmpeg", "-v", "info", "-i", str(audio), "-af", "silencedetect=noise=-40dB:d=0.15", "-f", "null", "-"],
                       capture_output=True, text=True, timeout=60)
    found = re.findall(r"silence_start: (-?[\d.]+)[\s\S]*?silence_end: ([\d.]+)", p.stderr)
    return [(max(0.0, float(start)), float(end)) for start, end in found]


def out_of_pauses(words: list[Word], pauses: list[tuple[float, float]]) -> list[Word]:
    """Whisper counts the pause before a word as part of it, so the first word of a sentence would
    come up to a second early. A word that begins in a pause begins when that pause ends."""
    moved = []
    for word in words:
        start = next((end for begin, end in pauses if begin - 0.1 <= word["start"] < end), word["start"])
        moved.append({**word, "start": round(start, 3), "end": round(max(start, word["end"]), 3)})
    return moved


def speech_span(audio: Path) -> tuple[float, float]:
    """Where the voice starts and stops, without the silence around it; the whole audio when no
    speech is found (all silence, or too quiet to tell)."""
    total = duration(audio)
    p = subprocess.run(["ffmpeg", "-v", "info", "-i", str(audio), "-af", "silencedetect=noise=-40dB:d=0.15", "-f", "null", "-"],
                       capture_output=True, text=True, timeout=60)
    starts = [float(x) for x in re.findall(r"silence_start: ([\d.]+)", p.stderr)]
    ends = [float(x) for x in re.findall(r"silence_end: ([\d.]+)", p.stderr)]
    begin = ends[0] if starts and starts[0] < 0.05 and ends else 0.0
    finish = starts[-1] if starts and (len(starts) > len(ends) or ends[-1] >= total - 0.05) else total
    begin, finish = min(max(begin, 0.0), total), min(max(finish, 0.0), total)
    if finish - begin < 0.1:
        return 0.0, total
    return begin, finish


def estimated_words(tokens: list[str], begin: float, end: float) -> list[Word]:
    """Spread words over a stretch of speech by length, with room for the pause after a comma or a
    sentence. Only good for the few words between two known ones: over a whole narration it drifts."""
    if not tokens or end <= begin:
        return []
    weights = [len(t) + 2 + (6 if t[-1] in ".!?" else 3 if t[-1] in ",;:" else 0) for t in tokens]
    scale = (end - begin) / sum(weights)
    words: list[Word] = []
    at = begin
    for token, weight in zip(tokens, weights):
        pause = (6 if token[-1] in ".!?" else 3 if token[-1] in ",;:" else 0) * scale
        words.append({"text": token, "start": round(at, 3), "end": round(at + weight * scale - pause, 3)})
        at += weight * scale
    return words


def hear(audio: str) -> None:
    """`tts.py --hear voice.mp3`, run with .venv's Python: the words Whisper hears, as JSON on stdout."""
    import numpy
    from faster_whisper import WhisperModel
    # Decoded by ffmpeg, not by faster-whisper's PyAV, whose newer releases it cannot call.
    pcm = subprocess.run(["ffmpeg", "-v", "error", "-i", audio, "-f", "f32le", "-ac", "1", "-ar", "16000", "-"],
                         capture_output=True, timeout=60, check=True).stdout
    model = WhisperModel(WHISPER_MODEL, device="cpu", compute_type="int8")
    segments, _ = model.transcribe(numpy.frombuffer(pcm, dtype=numpy.float32), language="id", word_timestamps=True, condition_on_previous_text=False)
    print(json.dumps([{"text": w.word.strip(), "start": round(float(w.start), 3), "end": round(float(w.end), 3)}
                      for segment in segments for w in segment.words or []]))


def heard_words(audio: Path) -> list[Word]:
    if not VENV_PYTHON.is_file():
        fail("faster-whisper is not installed on the server, so captions cannot be synced (see video-worker/README.md).")
    # The voice's API key is of no use to it.
    env = {name: value for name, value in os.environ.items() if name != "NAYA_TTS_KEY"}
    try:
        p = subprocess.run([str(VENV_PYTHON), str(Path(__file__).resolve()), "--hear", str(audio)],
                           capture_output=True, text=True, timeout=HEAR_TIMEOUT, env=env)
    except subprocess.TimeoutExpired:
        fail(f"Whisper did not finish listening to the voiceover within {HEAR_TIMEOUT} s.")
    if p.returncode != 0:
        fail(f"Whisper could not time the voiceover (see video-worker/README.md): {p.stderr.strip()[-300:]}")
    return json.loads(p.stdout.strip().splitlines()[-1])


def plain(token: str) -> str:
    return re.sub(r"[^\w%]", "", token.lower())


def aligned_words(tokens: list[str], heard: list[Word], begin: float, end: float) -> tuple[list[Word], float]:
    """The script's words at the times they were heard, and the share of them that was matched. Words
    heard differently (numbers, brand names) are spread between their matched neighbours."""
    match = difflib.SequenceMatcher(None, [plain(t) for t in tokens], [plain(w["text"]) for w in heard], autojunk=False)
    at = {block.a + i: heard[block.b + i] for block in match.get_matching_blocks() for i in range(block.size)}
    words: list[Word] = []
    i = 0
    while i < len(tokens):
        if i in at:
            words.append({"text": tokens[i], "start": at[i]["start"], "end": at[i]["end"]})
            i += 1
            continue
        stop = next((j for j in range(i, len(tokens)) if j in at), len(tokens))
        left = words[-1]["end"] if words else begin
        right = at[stop]["start"] if stop < len(tokens) else end
        right = max(right, left)
        words += estimated_words(tokens[i:stop], left, right) or [{"text": t, "start": left, "end": left} for t in tokens[i:stop]]
        i = stop
    return words, len(at) / len(tokens) if tokens else 0.0


def sentences(text: str, words: list[Word], total: float) -> list[Word]:
    """When each sentence of the script is spoken."""
    timed, _ = aligned_words(text.split(), words, words[0]["start"] if words else 0.0, words[-1]["end"] if words else total)
    out: list[Word] = []
    fresh = True
    for word in timed:
        if fresh:
            out.append(dict(word))
        else:
            out[-1]["text"] += f" {word['text']}"
            out[-1]["end"] = word["end"]
        fresh = bool(re.search(r"[.!?…][\"'”’)]*$", word["text"]))
    return out


def gemini(text: str, gender: str, key: str, out: Path) -> list[Word]:
    data = post_json(f"https://generativelanguage.googleapis.com/v1beta/models/{GEMINI_MODEL}:generateContent", {
        "contents": [{"parts": [{"text": f"{GEMINI_STYLE} {text}"}]}],
        "generationConfig": {
            "responseModalities": ["AUDIO"],
            "speechConfig": {"voiceConfig": {"prebuiltVoiceConfig": {"voiceName": VOICES["gemini"][gender]}}},
        },
    }, {"x-goog-api-key": key})
    try:
        audio = data["candidates"][0]["content"]["parts"][0]["inlineData"]
    except (KeyError, IndexError):
        fail(f"Gemini returned no audio: {json.dumps(data)[:400]}")
    to_mp3(base64.b64decode(audio.get("data") or ""), audio.get("mimeType", ""), out)
    if duration(out) < MIN_SECONDS:
        fail("Gemini returned no usable audio (empty or too short).")
    words, matched = aligned_words(text.split(), heard_words(out), *speech_span(out))
    if matched < MIN_MATCH:
        fail(f"only {matched:.0%} of the narration was recognised in Gemini's audio, so captions cannot be synced; run this again.")
    return out_of_pauses(words, silences(out))


def elevenlabs(text: str, gender: str, key: str, out: Path) -> list[Word]:
    data = post_json(f"https://api.elevenlabs.io/v1/text-to-speech/{VOICES['elevenlabs'][gender]}/with-timestamps?output_format=mp3_44100_128",
                     {"text": text, "model_id": ELEVENLABS_MODEL}, {"xi-api-key": key})
    out.write_bytes(base64.b64decode(data["audio_base64"]))
    alignment = data.get("alignment") or {}
    chars = alignment.get("characters", [])
    starts = alignment.get("character_start_times_seconds", [])
    ends = alignment.get("character_end_times_seconds", [])
    words: list[Word] = []
    current: Word | None = None
    for char, start, end in zip(chars, starts, ends):  # characters into words, split on whitespace
        if char.isspace():
            current = None
            continue
        if current is None:
            current = {"text": "", "start": round(start, 3), "end": round(end, 3)}
            words.append(current)
        current["text"] += char
        current["end"] = round(end, 3)
    return words


def main() -> None:
    if len(sys.argv) == 3 and sys.argv[1] == "--hear":
        return hear(sys.argv[2])
    if len(sys.argv) != 2:
        fail("usage: python3 tts.py narration.txt")
    text = re.sub(r"\s+", " ", Path(sys.argv[1]).read_text()).strip()
    if not text:
        fail("the narration is empty.")
    provider = os.environ.get("NAYA_TTS_PROVIDER", "edge")
    gender = os.environ.get("NAYA_TTS_VOICE", "female")
    key = os.environ.get("NAYA_TTS_KEY", "")
    if provider not in VOICES or gender not in VOICES[provider]:
        fail(f"unknown provider or voice: {provider}/{gender}")
    if provider != "edge" and not key:
        fail(f"no API key for {provider}; set it in Naya › Video Reels.")
    out = Path("voice.mp3")
    words = (edge(text, gender, out) if provider == "edge" else gemini(text, gender, key, out) if provider == "gemini"
             else google(text, gender, key, out) if provider == "google" else elevenlabs(text, gender, key, out))
    seconds = duration(out)
    if seconds < MIN_SECONDS:
        out.unlink(missing_ok=True)
        fail(f"{provider} returned no usable audio ({seconds:.2f} s).")
    Path("words.json").write_text(json.dumps(words, ensure_ascii=False, indent=1))
    spoken = sentences(text, words, seconds)
    Path("sentences.json").write_text(json.dumps(spoken, ensure_ascii=False, indent=1))
    print(f"voice.mp3: {seconds:.2f} s, {len(words)} words in words.json, {len(spoken)} sentences in sentences.json ({provider}, {gender})")


if __name__ == "__main__":
    main()
