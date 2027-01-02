"""python -m unittest scripts/test_research_trip_focus.py"""
import importlib.util
import json
import tempfile
import unittest
from pathlib import Path

spec = importlib.util.spec_from_file_location("focus", Path(__file__).with_name("research-trip-focus.py"))
focus = importlib.util.module_from_spec(spec)
spec.loader.exec_module(focus)


def part(start, end, duration, stops=()):
    points = [start, *stops, end]
    return {"departure_airport_code": start, "arrival_airport_code": end, "departure_time": "4:40\u202fAM", "arrival_time": "12:07\u202fPM",
            "flight_duration": duration, "departure_arrival_day_difference": 0, "stops": [{"airport": s} for s in stops],
            "legs": [{"marketing_airline_name": "Copa", "departure_airport_code": a, "departure_airport_city_name": {"MIA": "Miami"}.get(a, a),
                      "arrival_airport_city_name": b} for a, b in zip(points, points[1:])]}


def option(price, back_duration):
    return {"slices": [part("MIA", "LIS", "6h 27m", ["PTY"]), part("LIS", "MIA", back_duration)],
            "price": {"average_price_per_ticket": {"value": str(price)}}}


def transcript(form, searches):
    lines = ["not json"]
    for i, (name, given, result) in enumerate(searches):
        lines.append(json.dumps({"type": "assistant", "message": {"content": [{"type": "tool_use", "id": str(i), "name": name, "input": given}]}}))
        lines.append(json.dumps({"type": "user", "message": {"content": [{"type": "tool_result", "tool_use_id": str(i), "content": result}]}}))
    return [*lines, json.dumps({"type": "result", "structured_output": form})]


HOTEL = {"hotel_id": "42", "hotel_name": "Inn", "avg_nightly_price": 161, "total_price": 1321, "guest_rating": "8.4", "guest_review_count": 25}
FORM = {"summary": "s", "mustKnow": [{"title": "Real", "sourceUrl": "https://a.gov/x"}, {"title": "Invented", "sourceUrl": "https://b.gov/y"}],
        "ideas": [{"name": "Beach", "sourceUrl": "https://made.up/z"}]}
LINES = transcript(FORM, [
    (focus.FLIGHTS, {}, json.dumps({"options": [option(724.59, "16h 2m"), option(724.59, "6h 30m"), option(900, "5h"), {"broken": 1}]})),
    (focus.HOTELS, {"destination": "Lisbon, Portugal"}, json.dumps({"data": [HOTEL]})),
    (focus.HOTELS, {"destination": "Porto"}, "too long to show"),
    ("WebSearch", {}, 'Links: [{"url":"https://a.gov/x"}]'),
])


class FocusTest(unittest.TestCase):
    def test_prices_come_from_expedias_results(self):
        found = focus.research_from(LINES)
        self.assertEqual([(f["pricePerPerson"], f["back"]["duration"]) for f in found["flights"]], [(724.59, "6h 30m")])
        self.assertEqual(found["flights"][0]["out"], {"departs": "4:40 AM", "arrives": "12:07 PM", "duration": "6h 27m", "stops": "1 stop in Panama City"})
        self.assertEqual((found["flights"][0]["fromCity"], found["flights"][0]["toCity"]), ("Miami", "Lisbon"))
        self.assertEqual(found["stays"], [{"id": "42", "name": "Inn", "place": "Lisbon", "nightlyPrice": 161, "totalPrice": 1321, "guestRating": 8.4, "reviews": 25}])

    def test_an_address_claude_never_saw_is_not_passed_on(self):
        found = focus.research_from(LINES)
        self.assertEqual([f["title"] for f in found["mustKnow"]], ["Real"])
        self.assertIsNone(found["ideas"][0]["sourceUrl"])
        self.assertEqual(len(focus.research_from(LINES, "use https://b.gov/y")["mustKnow"]), 2, "a link the Pi supplied counts")

    def run_with(self, errand, ask):
        posted = []

        def http(url, token, body=None):
            if body is None:
                return errand
            posted.append(body)
            return {"saved": True, "ok": "research" in body}

        with tempfile.TemporaryDirectory() as tmp:
            return focus.run("http://pi", "t", Path(tmp), ask=ask, http=http), posted

    def test_nothing_due_never_starts_claude(self):
        self.assertEqual(self.run_with({"due": False}, lambda *_: self.fail("asked Claude")), (False, []))

    def test_results_or_the_reason_go_back_to_the_pi(self):
        errand = {"due": True, "key": "k", "prompt": "p", "schema": {}}
        done, posted = self.run_with(errand, lambda *_: LINES)
        self.assertTrue(done)
        self.assertEqual(posted[0]["key"], "k")
        with self.assertLogs("trip-focus", "ERROR"):
            done, posted = self.run_with(errand, lambda *_: [json.dumps({"type": "result", "is_error": True, "result": "usage limit"})])
        self.assertFalse(done)
        self.assertIn("usage limit", posted[0]["error"])


if __name__ == "__main__":
    unittest.main()
