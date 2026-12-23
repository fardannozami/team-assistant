"""python3 -m unittest discover -s video-worker"""
import json
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import tts


def word(text, start, end):
    return {"text": text, "start": start, "end": end}


class AlignTest(unittest.TestCase):
    def test_script_words_take_the_times_they_were_heard(self):
        heard = [word("Halo,", 0.2, 0.5), word("semua", 2.0, 2.4)]
        words, matched = tts.aligned_words(["Halo", "semua!"], heard, 0.0, 3.0)
        self.assertEqual(words, [word("Halo", 0.2, 0.5), word("semua!", 2.0, 2.4)])
        self.assertEqual(matched, 1.0)

    def test_words_heard_differently_stay_between_their_neighbours(self):
        heard = [word("Hemat", 1.0, 1.4), word("empat", 1.5, 1.8), word("puluh", 1.8, 2.1), word("waktu", 3.0, 3.3)]
        words, matched = tts.aligned_words("Hemat 40% banget waktu Digdaya".split(), heard, 0.0, 4.0)
        self.assertEqual([w["text"] for w in words], "Hemat 40% banget waktu Digdaya".split())
        self.assertAlmostEqual(matched, 2 / 5)
        self.assertGreaterEqual(words[1]["start"], 1.4)
        self.assertLessEqual(words[2]["end"], 3.0)
        self.assertGreaterEqual(words[4]["start"], 3.3)
        self.assertLessEqual(words[4]["end"], 4.0)
        starts = [w["start"] for w in words]
        self.assertEqual(starts, sorted(starts))

    def test_no_room_between_neighbours_keeps_every_word(self):
        words, _ = tts.aligned_words(["a", "x", "b"], [word("a", 0, 1), word("b", 1, 2)], 0, 2)
        self.assertEqual(words[1], word("x", 1, 1))

    def test_a_word_does_not_start_in_the_pause_before_it(self):
        words = [word("satu.", 0.1, 1.0), word("Dua", 1.0, 2.2), word("tiga", 2.2, 2.5)]
        self.assertEqual([w["start"] for w in tts.out_of_pauses(words, [(1.05, 1.9), (2.6, 3.0)])], [0.1, 1.9, 2.2])

    def test_sentences_follow_the_script(self):
        words = [word("Halo", 0.1, 0.4), word("dunia", 0.5, 0.9), word("Coba", 2.0, 2.3), word("sekarang", 2.4, 3.0)]
        self.assertEqual(tts.sentences('Halo dunia! Coba "sekarang."', words, 3.2),
                         [word("Halo dunia!", 0.1, 0.9), word('Coba "sekarang."', 2.0, 3.0)])
        self.assertEqual(len(tts.sentences("Halo dunia.", [], 2.0)), 1)


class HearTest(unittest.TestCase):
    def test_reads_whisper_and_keeps_the_key_from_it(self):
        done = subprocess.CompletedProcess([], 0, "notice\n" + json.dumps([word("a", 0, 1)]) + "\n", "")
        with tempfile.NamedTemporaryFile() as python, mock.patch.object(tts, "VENV_PYTHON", Path(python.name)), \
                mock.patch.dict(tts.os.environ, {"NAYA_TTS_KEY": "secret"}), \
                mock.patch.object(tts.subprocess, "run", return_value=done) as run:
            self.assertEqual(tts.heard_words(Path("voice.mp3")), [word("a", 0, 1)])
        self.assertNotIn("NAYA_TTS_KEY", run.call_args.kwargs["env"])

    def test_fails_rather_than_guessing(self):
        with mock.patch.object(tts, "VENV_PYTHON", Path("/nonexistent/python")), mock.patch("sys.stderr"), \
                self.assertRaises(SystemExit):
            tts.heard_words(Path("voice.mp3"))


if __name__ == "__main__":
    unittest.main()
