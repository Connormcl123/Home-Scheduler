"""python -m unittest scripts/test_read_package_emails.py"""
import importlib.util
import tempfile
import unittest
from pathlib import Path

spec = importlib.util.spec_from_file_location("reader", Path(__file__).with_name("read-package-emails.py"))
reader = importlib.util.module_from_spec(spec)
spec.loader.exec_module(reader)

FORM = {"type": "object", "additionalProperties": False, "properties": {"status": {"type": "string"}}, "required": ["status"]}


class FakePi:
    def __init__(self, ids):
        self.emails = [{"id": i, "text": f"email {i}"} for i in ids]
        self.posted = []

    def __call__(self, url, token, body=None):
        assert token == "t"
        if body is None:
            return {"instructions": "fill the form", "schema": FORM, "emails": self.emails}
        self.posted.append(body["results"])
        return {"applied": sum("update" in r for r in body["results"]), "failed": sum("update" not in r for r in body["results"]), "ignored": 0}


class ReaderTest(unittest.TestCase):
    def test_each_email_gets_its_form_and_a_missing_one_counts_as_unread(self):
        pi = FakePi([f"m{n}" for n in range(10)])

        def read(chunk, instructions, schema, work_dir, claude):
            self.assertEqual(instructions, "fill the form")
            return [{"id": e["id"], "status": "shipped"} for e in chunk if e["id"] != "m3"]

        with tempfile.TemporaryDirectory() as tmp:
            totals = reader.run("http://pi", "t", Path(tmp), read=read, http=pi)
        self.assertEqual([len(batch) for batch in pi.posted], [8, 2])
        self.assertEqual(pi.posted[0][0], {"id": "m0", "update": {"status": "shipped"}})
        self.assertEqual(pi.posted[0][3], {"id": "m3"})
        self.assertEqual(totals, {"applied": 9, "failed": 1, "ignored": 0})

    def test_a_failed_claude_run_sends_nothing_so_no_try_is_used(self):
        pi = FakePi(["m1"])

        def read(*_):
            raise RuntimeError("usage limit reached")

        with tempfile.TemporaryDirectory() as tmp:
            reader.run("http://pi", "t", Path(tmp), read=read, http=pi)
        self.assertEqual(pi.posted, [])

    def test_the_batch_form_wraps_the_pis_form_with_an_id(self):
        schema = reader.batch_schema(FORM)
        item = schema["properties"]["results"]["items"]
        self.assertEqual(item["required"], ["id", "status"])
        self.assertEqual(FORM["required"], ["status"], "the Pi's form is left as it was")


if __name__ == "__main__":
    unittest.main()
