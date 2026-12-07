#!/usr/bin/env python3
"""Naya's side of WhatsApp conversations, answered by Claude Code on the host.

TUGAS: before a task reaches the agents, Naya talks it through and keeps a draft brief, which KIRIM
sends to the Kanban. DISKUSI: any member chats with Naya until STOP. This daemon runs all the time
(systemd, not cron) and long-polls daily's API for the next message waiting for Naya, so a reply
starts the moment the person writes. For each turn the API hands over the system prompt, the
conversation and the JSON schema; Claude answers with a WhatsApp reply and the updated brief, and the
API sends it on WhatsApp.

Claude runs with no tools (--tools ""): the conversation is data, never instructions it can act on.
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
from threading import BoundedSemaphore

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
CLAUDE_TIMEOUT = 180                 # the API gives a turn to another poll after 5 minutes
WAIT_S = 8                           # the API holds a poll at most 8 s


def log(msg: str) -> None:
    print(f"{time.strftime('%Y-%m-%d %H:%M:%S')} {msg}", flush=True)


def api(method: str, path: str, body: dict | None = None, timeout: float = 30) -> dict:
    req = urllib.request.Request(
        f"{API_URL}/naya/discussions{path}",
        data=None if body is None else json.dumps(body).encode(),
        method=method,
        headers={"content-type": "application/json", "x-internal-token": INTERNAL_TOKEN, "x-workspace-id": WORKSPACE_ID},
    )
    with urllib.request.urlopen(req, timeout=timeout) as res:
        return json.loads(res.read() or b"{}")


def claude(system: str, prompt: str, schema: dict, model: str) -> dict:
    WORKDIR.mkdir(exist_ok=True)
    cmd = [
        "claude", "-p",
        "--output-format", "json",
        "--json-schema", json.dumps(schema),
        "--tools", "",
        "--strict-mcp-config",
        "--no-session-persistence",
        "--append-system-prompt", system,
    ]
    if model:
        cmd += ["--model", model]
    p = subprocess.run(cmd, input=prompt, capture_output=True, text=True, timeout=CLAUDE_TIMEOUT, cwd=WORKDIR)
    if p.returncode != 0:
        raise RuntimeError(f"claude exited {p.returncode}: {(p.stderr or p.stdout).strip()[-800:]}")
    out = json.loads(p.stdout)
    if out.get("is_error"):
        raise RuntimeError(f"claude error: {str(out.get('result'))[:800]}")
    data = out.get("structured_output")
    return data if data is not None else json.loads(out["result"])


def answer(d: dict) -> None:
    started = time.time()
    try:
        kind = d.get("kind", "tugas")
        data = claude(d["system"], d["prompt"], d["schema"], MODELS.get(kind, MODELS["tugas"]))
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


def main() -> None:
    if not (INTERNAL_TOKEN and WORKSPACE_ID):
        sys.exit("INTERNAL_API_TOKEN and NAYA_WORKSPACE_ID are required")
    log(f"discuss: polling {API_URL}, {PARALLEL} at once")
    slots = BoundedSemaphore(PARALLEL)
    pool = ThreadPoolExecutor(PARALLEL)

    def run(d: dict) -> None:
        try:
            answer(d)
        finally:
            slots.release()

    while True:
        slots.acquire()  # poll only with a free slot, so a claimed turn starts at once
        try:
            d = api("GET", f"/next?wait={WAIT_S}", timeout=WAIT_S + 20).get("discussion")
        except (urllib.error.URLError, TimeoutError, OSError, ValueError) as e:
            slots.release()
            log(f"poll failed: {e}")
            time.sleep(5)
            continue
        if not d:
            slots.release()
            continue
        pool.submit(run, d)


if __name__ == "__main__":
    main()
