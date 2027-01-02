import { test } from "node:test";
import assert from "node:assert/strict";
import type { CalendarEvent } from "@mirror-dashboard/shared";
import { allDay, budgetLine, calendarColor, captionText, coming, dueLabel, moneyPace, placeOnRail, postedAgo, quietTimes, railHours, suggestionState, timeOf, todays, weatherLines } from "../src/home/homeText";

const at = (day: number, hour: number, minute = 0) => new Date(2026, 8, day, hour, minute).toISOString();
const event = (id: string, start: string, end?: string): CalendarEvent => ({ id, title: id, start, end, source: "ical" });
const now = new Date(2026, 8, 18, 15, 30);

test("today's events are picked out and all-day ones recognised", () => {
  const events = [event("later", at(18, 17)), event("tomorrow", at(19, 9)), event("early", at(18, 8)), event("holiday", at(18, 0), at(19, 0))];
  assert.deepEqual(todays(events, now).map((e) => e.id), ["holiday", "early", "later"]);
  assert.equal(allDay(events[3]), true);
  assert.equal(allDay(events[0]), false);
});

test("the rail runs 7 am to 10 pm and stretches for early or late events", () => {
  assert.deepEqual(railHours([], now), { start: 7, end: 22 });
  assert.deepEqual(railHours([event("run", at(18, 5, 30), at(18, 6, 30)), event("late", at(18, 22), at(18, 23, 15))], now), { start: 5, end: 24 });
});

test("a trip under way shows on its second day, and one that ended at midnight does not", () => {
  const events = [event("trip", at(17, 9), at(20, 9)), event("holiday", at(17, 0), at(18, 0)), event("late", at(17, 22), at(18, 1))];
  assert.deepEqual(todays(events, now).map((e) => e.id), ["trip", "late"]);
  assert.deepEqual(railHours([events[2]], now), { start: 7, end: 22 });
});

test("coming up skips today and anything past two weeks", () => {
  const events = [event("today", at(18, 18)), event("far", at(30, 12) as string), event("sat", at(19, 9)), event("tue", at(22, 11))];
  assert.deepEqual(coming(events, now, 3).map((e) => e.id), ["sat", "tue", "far"]);
  assert.deepEqual(coming([event("oct", new Date(2026, 9, 19, 12).toISOString())], now, 3), []);
});

test("due labels read naturally and flag overdue tasks", () => {
  assert.equal(dueLabel(null, now), null);
  assert.deepEqual(dueLabel("2026-09-09", now), { text: "Overdue since Sep 9", late: true });
  assert.equal(dueLabel("2026-09-18", now)?.text, "Due today");
  assert.equal(dueLabel("2026-09-19", now)?.text, "Due tomorrow");
  assert.equal(dueLabel("2026-09-22", now)?.text, "Due Tuesday");
  assert.equal(dueLabel("2026-10-02", now)?.text, "Due Oct 2");
});

test("budget pace compares spending with an even month", () => {
  const pace = moneyPace(587, 2360, now);
  assert.equal(pace.over, false);
  assert.equal(Math.round(pace.expectedPercent), 60);
  assert.equal(moneyPace(2000, 2360, now).over, true);
  assert.equal(moneyPace(3000, 2360, now).spentPercent, 100);
});

test("times are short and lower case", () => {
  assert.equal(timeOf(new Date(2026, 8, 18, 9, 45)), "9:45 am");
});

test("a posted clip says how long ago, then the day, then the date", () => {
  const ago = (day: number, hour: number, minute = 0) => postedAgo(new Date(2026, 8, day, hour, minute).toISOString(), now);
  assert.equal(ago(18, 15, 29), "just now");
  assert.equal(ago(18, 15, 5), "25 min ago");
  assert.equal(ago(18, 14, 30), "1 hour ago");
  assert.equal(ago(18, 9), "7 hours ago");
  assert.equal(ago(17, 23), "yesterday");
  assert.equal(ago(15, 12), "Tuesday");
  assert.equal(ago(2, 12), "Sep 2");
});

test("hashtags are dropped from a clip's caption on the wall", () => {
  assert.equal(captionText("Jen makes it official. #MormonWives #SLOMW"), "Jen makes it official.");
  assert.equal(captionText("#only #tags"), "#only #tags");
});

test("suggestion rows say what happened", () => {
  assert.equal(suggestionState("open"), "Tap to preview");
  assert.equal(suggestionState("picked"), "Clipping…");
  assert.equal(suggestionState("clipping"), "Clipping…");
  assert.equal(suggestionState("sent"), "Sent to Telegram");
  assert.equal(suggestionState("failed"), "Couldn't clip this one");
});

test("short events close together never cover each other", () => {
  const hours = { start: 7, end: 22 };
  const near = placeOnRail([event("a", at(18, 13), at(18, 13, 30)), event("b", at(18, 13, 45), at(18, 14, 15))], now, hours, 14);
  assert.deepEqual(near.spots.map((spot) => spot.lane), [0, 1]);
  const apart = placeOnRail([event("a", at(18, 9), at(18, 11)), event("b", at(18, 13))], now, hours, 14);
  assert.equal(apart.lanes, 1);
  const late = placeOnRail([event("z", at(18, 21, 45), at(18, 22))], now, hours, 14).spots[0];
  assert.equal(late.left + late.width, 100);
});

test("being over budget is said plainly", () => {
  assert.deepEqual(budgetLine(2824, 2360, now), { text: "$464 over the $2,360 budget", over: true });
  assert.equal(budgetLine(587, 2360, now).text, "$1,773 left of $2,360, on track for the month");
});

test("the weather says how it feels, what is coming, and its age when old", () => {
  const weather = {
    locationName: "Home", asOf: new Date(2026, 8, 18, 15, 20).toISOString(),
    current: { temperature: 22, apparentTemperature: 15, windSpeed: 4, weatherCode: 0, description: "Clear" },
    daily: [{ date: "2026-09-18", high: 42, low: 22, weatherCode: 3, description: "Cloudy" }]
  };
  assert.deepEqual(weatherLines(weather, now), ["Clear, feels like 15°", "High 42°, low 22°, cloudy later"]);
  assert.equal(weatherLines({ ...weather, asOf: new Date(2026, 8, 18, 7, 55).toISOString() }, now)[2], "As of 7:55 am");
});

test("each calendar keeps one colour, and times match the clock's style", () => {
  assert.equal(calendarColor({ id: "0-abc" }), calendarColor({ id: "0-xyz-2026-09-18" }));
  assert.notEqual(calendarColor({ id: "0-abc" }), calendarColor({ id: "3-abc" }));
  assert.equal(calendarColor({ id: "local-4" }), "var(--amb-accent)");
  assert.equal(quietTimes("Gym at 8:45 AM, AM radio"), "Gym at 8:45 am, AM radio");
});
