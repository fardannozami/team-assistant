#!/usr/bin/env python3
"""Indonesian voiceover for a reel, with word timings for synced captions.

    python3 tts.py narration.txt            # writes voice.mp3 and words.json next to it (in the cwd)

words.json is a list of {"text", "start", "end"} in seconds, one entry per spoken word.

The provider comes from the worker (the workspace's choice in Naya), through the environment:
  NAYA_TTS_PROVIDER  edge (Microsoft Edge's online voices: free, no key) | google | elevenlabs
  NAYA_TTS_VOICE     female | male
  NAYA_TTS_KEY       the workspace's API key for google or elevenlabs
Only the standard library is used, except edge-tts for Edge: installed in the system Python or in
.venv next to this file (python3 -m venv .venv && .venv/bin/pip install edge-tts), which this
script then switches to.
"""
from __future__ import annotations

import asyncio
import base64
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
    "google": {"female": "id-ID-Wavenet-A", "male": "id-ID-Wavenet-B"},
    # ElevenLabs premade voices (available on every plan); eleven_multilingual_v2 speaks Indonesian.
    "elevenlabs": {"female": "EXAVITQu4vr4xnSDxMaL", "male": "JBFqnCBsd6RMkjVDRZzb"},
}
ELEVENLABS_MODEL = "eleven_multilingual_v2"
VENV_PYTHON = Path(__file__).resolve().parent / ".venv" / "bin" / "python"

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
    return float(p.stdout.strip() or 0)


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
    words = edge(text, gender, out) if provider == "edge" else google(text, gender, key, out) if provider == "google" else elevenlabs(text, gender, key, out)
    Path("words.json").write_text(json.dumps(words, ensure_ascii=False, indent=1))
    print(f"voice.mp3: {duration(out):.2f} s, {len(words)} words in words.json ({provider}, {gender})")


if __name__ == "__main__":
    main()
