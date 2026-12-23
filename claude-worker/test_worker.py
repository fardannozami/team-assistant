"""python3 -m unittest discover -s claude-worker"""
import json
import subprocess
import tempfile
import time
import unittest
from pathlib import Path
from unittest import mock

import worker

LOGGED_OUT = "Failed to authenticate: this login reached its time limit and cannot be renewed. Run `claude auth login` to sign in again"
WEEKLY = "You've hit your weekly limit · resets 12am (UTC)"


def ran(code: int, **result) -> subprocess.CompletedProcess:
    # Long trailing fields, as in real output: the tail of the JSON never shows the reason.
    event = {"type": "result", **result, "subagent_stats": {"padding": "x" * 1000}}
    return subprocess.CompletedProcess([], code, json.dumps(event) + "\n", "")


class PauseTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.pause = Path(tmp.name) / ".pause.json"
        self.alert = mock.Mock(return_value=True)
        self.run = mock.Mock()
        self.log = mock.Mock()
        for name, value in {"PAUSE": self.pause, "WORKDIR": Path(tmp.name) / "work", "alert": self.alert, "log": self.log}.items():
            patch = mock.patch.object(worker, name, value)
            patch.start()
            self.addCleanup(patch.stop)
        patch = mock.patch.object(worker.subprocess, "run", self.run)
        patch.start()
        self.addCleanup(patch.stop)

    def fail(self, message, code=1, **extra):  # noqa: A003
        self.run.return_value = ran(code, is_error=True, result=message, **extra)
        with self.assertRaises(RuntimeError) as caught:
            worker.claude("s", "p", {})
        return caught.exception

    def expire(self):
        state = json.loads(self.pause.read_text())
        self.pause.write_text(json.dumps({**state, "until": 0}))

    def test_logout_and_limit_pause_with_claudes_own_words(self):
        for kind, message in (("auth", LOGGED_OUT), ("limit", WEEKLY)):
            with self.subTest(kind):
                error = self.fail(message)
                self.assertIsInstance(error, worker.ClaudeUnavailable)
                self.assertEqual((error.kind, str(error)), (kind, message))
                self.assertTrue(worker.paused())
        self.assertEqual(self.alert.call_count, 2)  # a new kind is a new incident

    def test_other_errors_do_not_pause(self):
        for message in ("API Error: 529 Overloaded", "API Error: 429 rate_limit_error", "Prompt is too long"):
            with self.subTest(message):
                error = self.fail(message)
                self.assertNotIsInstance(error, worker.ClaudeUnavailable)
                self.assertIn(message, str(error))
        self.assertFalse(self.pause.exists())

    def test_one_alert_per_incident_until_claude_answers(self):
        self.fail(WEEKLY)
        self.fail(WEEKLY)
        self.expire()
        self.assertFalse(worker.paused())
        self.fail(WEEKLY)
        self.assertTrue(worker.paused())
        self.assertEqual(self.alert.call_count, 1)

        self.run.return_value = ran(0, is_error=False, structured_output={"ok": 1})
        self.assertEqual(worker.claude("s", "p", {}), {"ok": 1})
        self.assertFalse(self.pause.exists())
        self.fail(WEEKLY)
        self.assertEqual(self.alert.call_count, 2)

    def test_unsent_alert_is_tried_again(self):
        self.alert.return_value = False
        self.fail(LOGGED_OUT)
        self.expire()
        self.fail(LOGGED_OUT)
        self.assertEqual(self.alert.call_count, 2)

    def test_an_older_call_finishing_does_not_lift_the_pause(self):
        started = time.time() - 60
        self.fail(WEEKLY)
        worker.resume(started)
        self.assertTrue(worker.paused())

    def test_unreadable_pause_file_does_not_stop_the_worker(self):
        self.pause.write_text("{")
        self.assertFalse(worker.paused())

    def test_queue_stops_after_the_first_failure(self):
        tasks = [{"id": f"t{i}", "title": "x", "status": "ready", "created_at": i} for i in range(5)]
        self.run.return_value = ran(1, is_error=True, result=WEEKLY)
        hk = mock.Mock(side_effect=lambda cmd, *a, **k: json.dumps(tasks) if cmd == "list" else "{}")
        with mock.patch.object(worker, "hk", hk):
            worker.drain(1)
        self.assertEqual(self.run.call_count, 1)
        reclaims = [c for c in hk.call_args_list if c.args[0] == "reclaim"]
        self.assertEqual([c.args[-1] for c in reclaims], ["t0"])
        self.assertIn(WEEKLY, reclaims[0].args[2])

    def test_paused_run_starts_nothing(self):
        self.fail(WEEKLY)
        with mock.patch.object(worker, "hk", return_value="[]"), mock.patch.object(worker, "drain") as drain, \
                mock.patch.object(worker, "LOCK", self.pause.with_name(".lock")), mock.patch.object(worker.os, "chdir"):
            worker.main()
            drain.assert_not_called()
            self.expire()
            worker.main()
            drain.assert_called_once()


if __name__ == "__main__":
    unittest.main()
