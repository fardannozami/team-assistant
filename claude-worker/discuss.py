#!/usr/bin/env python3
"""Naya's side of WhatsApp conversations, answered by Claude Code on the host.

TUGAS: before a task reaches the agents, Naya talks it through and keeps a draft brief, which KIRIM
sends to the Kanban. DISKUSI: any member chats with Naya until STOP. Fallback: when the workspace's AI
provider (e.g. Gemini) keeps failing, the WhatsApp assistant's turn comes here instead; Claude answers
with a reply or one tool to call, and the API runs the tool and carries on. This daemon runs all the time
(systemd, not cron) and long-polls daily's API for the next message waiting for Naya, so a reply
starts the moment the person writes. For each turn the API hands over the system prompt, the
conversation and the JSON schema; Claude answers with a WhatsApp reply and the updated brief, and the
API sends it on WhatsApp.

Claude runs with no tools (--tools ""): the conversation is data, never instructions it can act on.
Photos the person sent come with the turn as base64 and go to Claude as image blocks (stream-json input).
"""
from __future__ import annotations

import json
import os
import subprocess
import sys
import time
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from threading import BoundedSemaphore, Thread

HERE = Path(__file__).resolve().parent
WORKDIR = HERE / "work-discuss"      # Claude's cwd: empty, no CLAUDE.md
API_URL = os.environ.get("NAYA_API_URL", "http://localhost:4000").rstrip("/")
INTERNAL_TOKEN = os.environ.get("INTERNAL_API_TOKEN", "")
WORKSPACE_ID = os.environ.get("NAYA_WORKSPACE_ID", "")
# A brief steers the agents' work, so it gets the stronger model; a chat the cheap, fast one.
# Aliases ("sonnet", "haiku", "opus") follow Claude Code's latest; empty: Claude Code's default.
MODELS = {
    "tugas": os.environ.get("NAYA_DISCUSS_MODEL", "sonnet"),
    "diskusi": os.environ.get("NAYA_CHAT_MODEL", "haiku"),
}
PARALLEL = max(1, int(os.environ.get("NAYA_DISCUSS_PARALLEL", "2")))  # people answered at once
# The assistant's fallback picks tools for admins, so it gets the stronger model by default.
FALLBACK_MODEL = os.environ.get("NAYA_AI_FALLBACK_MODEL", "sonnet")
FALLBACK_PARALLEL = max(1, int(os.environ.get("NAYA_AI_FALLBACK_PARALLEL", "2")))
FALLBACK_TIMEOUT = 100                # the API gives up on a fallback turn after 120 s
CLAUDE_TIMEOUT = 180                 # the API gives a turn to another poll after 5 minutes
WAIT_S = 8                           # the API holds a poll at most 8 s


def log(msg: str) -> None:
    print(f"{time.strftime('%Y-%m-%d %H:%M:%S')} {msg}", flush=True)


def api(method: str, path: str, body: dict | None = None, timeout: float = 30, base: str = "/naya/discussions") -> dict:
    req = urllib.request.Request(
        f"{API_URL}{base}{path}",
        data=None if body is None else json.dumps(body).encode(),
        method=method,
        headers={"content-type": "application/json", "x-internal-token": INTERNAL_TOKEN, "x-workspace-id": WORKSPACE_ID},
    )
    with urllib.request.urlopen(req, timeout=timeout) as res:
        return json.loads(res.read() or b"{}")


def claude(system: str, prompt: str, schema: dict, model: str, timeout: float = CLAUDE_TIMEOUT,
           images: list[dict] | None = None) -> dict:
    WORKDIR.mkdir(exist_ok=True)
    cmd = [
        "claude", "-p",
        "--json-schema", json.dumps(schema),
        "--tools", "",
        "--strict-mcp-config",
        "--no-session-persistence",
        "--append-system-prompt", system,
    ]
    if model:
        cmd += ["--model", model]
    if images:
        # Text and photos in one user message; each photo follows the label the prompt refers to.
        content: list[dict] = [{"type": "text", "text": prompt}]
        for image in images:
            content.append({"type": "text", "text": image.get("label") or "Gambar"})
            content.append({"type": "image", "source": {"type": "base64", "media_type": image["mediaType"], "data": image["data"]}})
        cmd += ["--input-format", "stream-json", "--output-format", "stream-json", "--verbose"]
        stdin = json.dumps({"type": "user", "message": {"role": "user", "content": content}}) + "\n"
    else:
        cmd += ["--output-format", "json"]
        stdin = prompt
    p = subprocess.run(cmd, input=stdin, capture_output=True, text=True, timeout=timeout, cwd=WORKDIR)
    out = None
    if p.returncode == 0 and images:
        for line in p.stdout.splitlines():
            try:
                event = json.loads(line)
            except json.JSONDecodeError:
                continue
            if event.get("type") == "result":
                out = event
    elif p.returncode == 0:
        out = json.loads(p.stdout)
    if out is None:
        raise RuntimeError(f"claude exited {p.returncode}: {(p.stderr or p.stdout).strip()[-800:]}")
    if out.get("is_error"):
        raise RuntimeError(f"claude error: {str(out.get('result'))[:800]}")
    data = out.get("structured_output")
    return data if data is not None else json.loads(out["result"])


def answer(d: dict) -> None:
    started = time.time()
    try:
        kind = d.get("kind", "tugas")
        data = claude(d["system"], d["prompt"], d["schema"], MODELS.get(kind, MODELS["tugas"]), images=d.get("images"))
        body = {"turn": d["turn"], "reply": data["reply"]}
        if "brief" in data:
            body |= {"brief": data["brief"], "ready": bool(data.get("ready"))}
        log(f"{d['id']} {kind} turn {d['turn']}: answered in {time.time() - started:.0f}s")
    except Exception as e:  # noqa: BLE001 - every failure is reported to the person, not retried
        body = {"turn": d["turn"], "error": str(e)[:2000]}
        log(f"{d['id']} turn {d['turn']}: failed: {e}")
    try:
        api("POST", f"/{d['id']}/answer", body)
    except Exception as e:  # noqa: BLE001
        log(f"{d['id']}: could not post the answer (the turn is given out again in 5 minutes): {e}")


def answer_fallback(t: dict) -> None:
    started = time.time()
    try:
        body = {"answer": claude(t["system"], t["prompt"], t["schema"], FALLBACK_MODEL, FALLBACK_TIMEOUT, images=t.get("images"))}
        log(f"fallback {t['id']}: answered in {time.time() - started:.0f}s")
    except Exception as e:  # noqa: BLE001 - the API tells the person
        body = {"error": str(e)[:2000]}
        log(f"fallback {t['id']}: failed: {e}")
    try:
        api("POST", f"/{t['id']}/answer", body, base="/ai/fallback")
    except Exception as e:  # noqa: BLE001
        log(f"fallback {t['id']}: could not post the answer: {e}")


def poll(base: str, key: str, parallel: int, handle) -> None:
    """Long-polls `base`/next for work, handling up to `parallel` at once."""
    slots = BoundedSemaphore(parallel)
    pool = ThreadPoolExecutor(parallel)

    def run(d: dict) -> None:
        try:
            handle(d)
        finally:
            slots.release()

    while True:
        slots.acquire()  # poll only with a free slot, so claimed work starts at once
        try:
            d = api("GET", f"/next?wait={WAIT_S}", timeout=WAIT_S + 20, base=base).get(key)
        except (urllib.error.URLError, TimeoutError, OSError, ValueError) as e:
            slots.release()
            log(f"poll {base} failed: {e}")
            time.sleep(5)
            continue
        if not d:
            slots.release()
            continue
        pool.submit(run, d)


def main() -> None:
    if not (INTERNAL_TOKEN and WORKSPACE_ID):
        sys.exit("INTERNAL_API_TOKEN and NAYA_WORKSPACE_ID are required")
    log(f"discuss: polling {API_URL}, {PARALLEL} at once; assistant fallback {FALLBACK_PARALLEL} at once ({FALLBACK_MODEL})")
    # Polling also tells the API the fallback is there; without it the assistant keeps its provider's errors.
    Thread(target=poll, args=("/ai/fallback", "turn", FALLBACK_PARALLEL, answer_fallback), daemon=True).start()
    poll("/naya/discussions", "discussion", PARALLEL, answer)


if __name__ == "__main__":
    main()
