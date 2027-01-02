"""python -m unittest scripts/test_write_trip_ideas.py"""
import importlib.util
import tempfile
import unittest
from pathlib import Path

spec = importlib.util.spec_from_file_location("writer", Path(__file__).with_name("write-trip-ideas.py"))
writer = importlib.util.module_from_spec(spec)
spec.loader.exec_module(writer)


class FakePi:
    def __init__(self, latest):
        self.latest = latest
        self.posted = []

    def __call__(self, url, token, body=None):
        assert token == "t"
        if body is None:
            return {"forDate": "2027-01-04", "latest": self.latest, "prompt": "six trips", "schema": {"type": "object"}}
        self.posted.append(body["deals"])
        return {"deals": body["deals"]}


def run(pi, ask, force=False):
    with tempfile.TemporaryDirectory() as tmp:
        return writer.run("http://pi", "t", Path(tmp), force, ask=ask, http=pi)


class WriterTest(unittest.TestCase):
    def test_sends_what_claude_wrote_for_the_pis_request(self):
        pi = FakePi("2027-01-01")

        def ask(prompt, schema, work_dir):
            self.assertEqual((prompt, schema), ("six trips", {"type": "object"}))
            return [{"destination": "Savannah, Georgia"}]

        self.assertTrue(run(pi, ask))
        self.assertEqual(pi.posted, [[{"destination": "Savannah, Georgia"}]])

    def test_a_second_run_the_same_day_does_not_ask_claude_again_unless_forced(self):
        pi = FakePi("2027-01-04")
        self.assertFalse(run(pi, lambda *_: self.fail("asked Claude")))
        self.assertTrue(run(pi, lambda *_: [{"destination": "Boone"}], force=True))

    def test_a_failed_claude_run_sends_nothing(self):
        pi = FakePi(None)

        def ask(*_):
            raise RuntimeError("usage limit reached")

        with self.assertRaises(RuntimeError):
            run(pi, ask)
        self.assertEqual(pi.posted, [])


if __name__ == "__main__":
    unittest.main()
