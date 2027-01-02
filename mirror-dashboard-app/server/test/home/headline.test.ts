import { test } from "node:test";
import assert from "node:assert/strict";
import type { CalendarEvent } from "@mirror-dashboard/shared";
import { homeEvents } from "../../src/services/dashboard.js";
import { localHeadline } from "../../src/services/homeHeadline.js";
import { summaryOf } from "../../src/services/news.js";

const now = new Date(2026, 11, 31, 8, 10);
const at = (day: number, hour: number, minute = 0) => new Date(2026, 11, day, hour, minute).toISOString();
const event = (title: string, start: string, end?: string): CalendarEvent => ({ id: title, title, start, end, source: "ical" });
const pkg = (item: string, arrivalStart: string | null, status: "shipped" | "delivered" = "shipped") => ({ item, status, arrivalStart, arrivalEnd: null });
const task = (title: string, dueDate: string | null) => ({ title, dueDate, completed: false });
const base = { now, events: [], tasks: [], packages: [] };

test("something about to start beats everything", () => {
  assert.equal(localHeadline({ ...base, events: [event("Dentist", at(31, 9))], tasks: [task("Bins", "2026-12-01")] }), "Dentist starts at 9:00 am.");
});

test("then what arrives today and what is overdue", () => {
  assert.equal(
    localHeadline({ ...base, events: [event("Party", at(31, 20))], packages: [pkg("Travel journal", "2026-12-31"), pkg("Late", "2026-12-04"), pkg("Coffee", "2026-12-31", "delivered")], tasks: [task("A", "2026-11-20"), task("B", "2026-12-01")] }),
    "Travel journal should arrive today, and 2 tasks are overdue."
  );
});

test("a delivery window that only opens today is not promised for today", () => {
  assert.equal(localHeadline({ ...base, packages: [{ item: "Journal", status: "shipped", arrivalStart: "2026-12-31", arrivalEnd: "2027-01-04" }] }), "");
  assert.equal(localHeadline({ ...base, packages: [{ item: "Journal", status: "out_for_delivery", arrivalStart: "2026-12-31", arrivalEnd: "2027-01-04" }] }), "Journal should arrive today.");
});

test("an event two days away is not news, and a quiet day says nothing", () => {
  assert.equal(localHeadline({ ...base, events: [event("open gym", at(33, 8))] }), "");
  assert.equal(localHeadline({ ...base, events: [event("Party", at(31, 20))] }), "Later today: Party at 8:00 pm.");
});

test("Home gets every event for two weeks, including a trip already under way", () => {
  const many = Array.from({ length: 12 }, (_, index) => event(`e${index}`, at(32, 9, index)));
  const events = [event("trip", at(29, 9), at(33, 9)), event("yesterday", at(30, 9), at(30, 10)), event("ended at midnight", at(30, 0), at(31, 0)), ...many, event("far", at(50, 9))];
  assert.deepEqual(homeEvents(events, now).map((item) => item.id), ["trip", ...many.map((item) => item.id)]);
});

test("a story's summary is plain text, cut at a sentence, and never just the title", () => {
  assert.equal(summaryOf("<p>One &amp; two.</p>", "T"), "One & two.");
  assert.equal(summaryOf("T", "T"), null);
  assert.equal(summaryOf(undefined, "T"), null);
  assert.equal(summaryOf(`${"a".repeat(200)}. ${"b".repeat(400)}`, "T"), `${"a".repeat(200)}.`);
});
