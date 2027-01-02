import { test } from "node:test";
import assert from "node:assert/strict";
import { greetingFor, nextDawn } from "../src/ambient";

const at = (day: number, hour: number) => new Date(2026, 11, day, hour, 15);

test("a chosen night ends at the next dawn", () => {
  assert.equal(nextDawn(at(30, 21)), new Date(2026, 11, 31, 5).getTime());
  assert.equal(nextDawn(at(31, 2)), new Date(2026, 11, 31, 5).getTime());
  assert.equal(nextDawn(at(30, 14)), new Date(2026, 11, 31, 5).getTime());
});

test("nobody is greeted with good night", () => {
  assert.equal(greetingFor(at(30, 22)), "Good evening");
  assert.equal(greetingFor(at(30, 2)), null);
});
