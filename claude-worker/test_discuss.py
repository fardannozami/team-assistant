"""python3 -m unittest discover -s claude-worker"""
import json
import os
import subprocess
import tempfile
import unittest
import urllib.error
from pathlib import Path
from unittest import mock

import discuss

CHECK = {"id": "i1", "idea": "Kopi literan langganan", "target": "Kantor kecil di Surabaya"}
POINTS = {"demand": 25, "difference": 8, "payment": 10, "margin": 9, "reach": 7}
ANSWER = {"criteria": {key: {"score": score, "reason": "Alasan."} for key, score in POINTS.items()}, "summary": "Perlu validasi.", "advisors": ["April Dunford", "Byron Sharp"], "report": "## Sidang"}


class IdeaTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.run = mock.Mock()
        self.api = mock.Mock(return_value={})
        for patch in (
            mock.patch.object(discuss, "WORKDIR", Path(tmp.name) / "work"),
            mock.patch.object(discuss, "api", self.api),
            mock.patch.object(discuss, "log", mock.Mock()),
            mock.patch.object(discuss.subprocess, "run", self.run),
            mock.patch.dict(os.environ, {"INTERNAL_API_TOKEN": "secret"}),
        ):
            patch.start()
            self.addCleanup(patch.stop)

    def returns(self, answer: dict):
        self.run.return_value = subprocess.CompletedProcess([], 0, json.dumps({"type": "result", "structured_output": answer}), "")

    def posted(self) -> dict:
        (method, path, body), kwargs = self.api.call_args
        self.assertEqual((method, path, kwargs), ("POST", "/i1/answer", {"base": "/naya/ideas"}))
        return body

    def test_council_gets_the_skill_web_tools_only_and_no_token(self):
        self.returns(ANSWER)
        discuss.answer_idea(CHECK)
        body = self.posted()
        self.assertEqual((body["status"], body["score"], body["report"]), ("done", 59, "## Sidang"))
        self.assertEqual(sum(item["max"] for item in body["criteria"]), 100)
        self.assertEqual(body["criteria"][0], {"name": "Permintaan pasar", "max": 30, "score": 25, "fatal": False, "reason": "Alasan."})
        cmd, kwargs = self.run.call_args.args[0], self.run.call_args.kwargs
        self.assertEqual(cmd[cmd.index("--tools") + 1], "WebSearch,WebFetch")
        system = cmd[cmd.index("--append-system-prompt") + 1]
        self.assertIn("# Marketing Council", system)
        self.assertEqual(system.count("<advisor file="), 12)
        self.assertLess(len(system.encode()), 128 * 1024)  # Linux's limit for one argument
        self.assertIn(CHECK["idea"], kwargs["input"])
        self.assertIn(CHECK["target"], kwargs["input"])
        self.assertNotIn("INTERNAL_API_TOKEN", kwargs["env"])

    def test_conversations_still_run_without_tools(self):
        self.returns({"reply": "hai"})
        discuss.claude("s", "p", {}, "haiku")
        cmd = self.run.call_args.args[0]
        self.assertEqual(cmd[cmd.index("--tools") + 1], "")
        self.assertNotIn("--allowedTools", cmd)

    def test_a_pdf_goes_along_as_a_document(self):
        self.returns({"reply": "hai", "brief": {"idea": "Kopi", "target": ""}, "ready": False})
        discuss.answer({"id": "d1", "turn": 1, "kind": "ceklaku", "system": "s", "prompt": "p", "schema": {}, "images": [],
                        "documents": [{"label": "Dokumen 1", "data": "JVBERg=="}]})
        self.assertEqual(self.api.call_args.args[2]["brief"], {"idea": "Kopi", "target": ""})
        content = json.loads(self.run.call_args.kwargs["input"])["message"]["content"]
        self.assertEqual([part.get("text") for part in content], ["p", "Dokumen 1", None])
        self.assertEqual(content[2], {"type": "document", "source": {"type": "base64", "media_type": "application/pdf", "data": "JVBERg=="}})

    def test_answer_is_cut_to_what_the_api_takes(self):
        self.returns({**ANSWER, "criteria": {key: {"score": 140, "reason": "x"} for key in POINTS}, "summary": "😀" * 1500, "advisors": ["  ", "Seth Godin"]})
        discuss.answer_idea(CHECK)
        body = self.posted()
        self.assertEqual((body["score"], len(body["summary"]), body["advisors"]), (100, 1000, ["Seth Godin"]))

    def test_one_fatal_aspect_keeps_the_total_under_validate_first(self):
        def total(**points):
            return discuss.score_idea({key: {"score": score, "reason": ""} for key, score in {**POINTS, **points}.items()})
        self.assertEqual(total(demand=30, payment=15, reach=15, margin=5)[0], 73)
        score, criteria = total(demand=30, payment=15, reach=15, margin=4)
        self.assertEqual((score, [item["name"] for item in criteria if item["fatal"]]), (44, ["Untung per penjualan"]))
        self.assertEqual(total(demand=2, difference=2, payment=2, margin=2, reach=2)[0], 10)

    def test_failures_are_reported(self):
        self.run.side_effect = subprocess.TimeoutExpired("claude", 900)
        discuss.answer_idea(CHECK)
        self.assertEqual(self.posted(), {"status": "failed", "error": "Waktu habis: lebih dari 15 menit."})
        self.run.side_effect = None
        self.run.return_value = subprocess.CompletedProcess([], 1, "", "weekly limit")
        discuss.answer_idea(CHECK)
        self.assertIn("weekly limit", self.posted()["error"])

    def test_the_answer_is_posted_again_while_the_api_is_away(self):
        self.returns({**ANSWER, "report": "a\0b"})
        self.api.side_effect = [urllib.error.URLError("refused"), urllib.error.HTTPError("", 502, "", None, None), {}]
        with mock.patch.object(discuss.time, "sleep") as sleep:
            discuss.answer_idea(CHECK)
        self.assertEqual([call.args[0] for call in sleep.call_args_list], [5, 15])
        self.assertEqual(self.api.call_count, 3)
        self.assertEqual((self.posted()["status"], self.posted()["report"]), ("done", "ab"))

    def test_gives_up_after_the_last_try(self):
        self.returns(ANSWER)
        self.api.side_effect = urllib.error.URLError("refused")
        with mock.patch.object(discuss.time, "sleep"):
            discuss.answer_idea(CHECK)
        self.assertEqual(self.api.call_count, len(discuss.IDEA_POST_DELAYS) + 1)

    def test_a_refused_answer_fails_the_check_and_one_not_awaited_is_dropped(self):
        self.returns({**ANSWER, "summary": ""})
        self.api.side_effect = [urllib.error.HTTPError("", 400, "", None, None), {}]
        discuss.answer_idea(CHECK)
        self.assertEqual(self.posted()["status"], "failed")
        self.assertIn("HTTP 400", self.posted()["error"])
        self.api.reset_mock()
        self.api.side_effect = urllib.error.HTTPError("", 409, "", None, None)
        discuss.answer_idea(CHECK)
        self.assertEqual(self.api.call_count, 1)


if __name__ == "__main__":
    unittest.main()
