import { test } from "node:test";
import assert from "node:assert/strict";
import { clockText, dayText, greetingLine, showDue, showKey, teaserLine, whenLabel } from "../src/home/weekendText";

// Monday Dec 28, 2026 at 8 AM, local time.
const monday = new Date(2026, 11, 28, 8, 0);
const plan = { id: "sat", kind: "family" as const, start: new Date(2027, 0, 2, 9, 0).toISOString(), end: new Date(2027, 0, 2, 12, 30).toISOString() };

test("the show plays on Monday, Wednesday and Friday, once a day, in daytime", () => {
  assert.equal(showDue(plan, monday, null), true);
  assert.equal(showDue(plan, monday, showKey(plan, monday)), false, "already played today");
  assert.equal(showDue(plan, new Date(2026, 11, 29, 8), null), false, "Tuesday");
  assert.equal(showDue(plan, new Date(2026, 11, 30, 6, 30), null), false, "too early");
  assert.equal(showDue(plan, new Date(2026, 11, 30, 21), null), false, "too late");
  assert.equal(showDue(plan, new Date(2026, 11, 30, 12), showKey(plan, monday)), true, "Wednesday plays again");
  assert.equal(showDue({ ...plan, start: new Date(2026, 11, 28, 7).toISOString() }, monday, null), false, "already started");
});

test("times read the way people say them", () => {
  assert.equal(clockText(new Date(2027, 0, 2, 9, 0)), "9 AM");
  assert.equal(clockText(new Date(2027, 0, 2, 12, 30)), "12:30 PM");
  assert.equal(clockText(new Date(2027, 0, 2, 0, 5)), "12:05 AM");
  assert.equal(whenLabel(plan, monday), "This Saturday, 9 AM to 12:30 PM");
  assert.equal(dayText(new Date(2027, 0, 1, 9), new Date(2026, 11, 31, 20)), "Tomorrow");
  assert.equal(dayText(new Date(2026, 11, 31, 20), new Date(2026, 11, 31, 8)), "Today");
  assert.equal(dayText(new Date(2027, 0, 9, 9), monday), "Saturday, Jan 9");
});

test("the greeting and teaser follow the day", () => {
  assert.equal(greetingLine(monday), "Happy Monday!");
  assert.equal(greetingLine(new Date(2027, 0, 1, 9)), "It's Friday!");
  assert.equal(teaserLine(plan, monday), "Here's a fun idea for the family, 5 days away");
  assert.equal(teaserLine({ ...plan, kind: "date" }, new Date(2027, 0, 1, 9)), "Here's a date idea for the two of you for tomorrow");
});
