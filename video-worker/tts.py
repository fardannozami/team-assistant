#!/usr/bin/env python3
"""Indonesian voiceover for a reel, with word timings for synced captions.

    python3 tts.py narration.txt            # writes voice.mp3 and words.json next to it (in the cwd)

words.json is a list of {"text", "start", "end"} in seconds, one entry per spoken word.

The provider comes from the worker (the workspace's choice in Naya), through the environment:
  NAYA_TTS_PROVIDER  edge (Microsoft Edge's online voices: free, no key) | gemini | google | elevenlabs
  NAYA_TTS_VOICE     female | male
  NAYA_TTS_KEY       the workspace's API key for gemini (its AI settings' key), google or elevenlabs
Only the standard library is used, except edge-tts for Edge: installed in the system Python or in
.venv next to this file (python3 -m venv .venv && .venv/bin/pip install edge-tts), which this
script then switches to.
"""
from __future__ import annotations

import asyncio
import base64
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
    """Gemini gives no word timings: spread the words over the speech by length, with room for the pause
    after a comma or a sentence. Close enough for captions shown a phrase at a time."""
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
    return estimated_words(text.split(), *speech_span(out))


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
    print(f"voice.mp3: {seconds:.2f} s, {len(words)} words in words.json ({provider}, {gender})")


if __name__ == "__main__":
    main()
