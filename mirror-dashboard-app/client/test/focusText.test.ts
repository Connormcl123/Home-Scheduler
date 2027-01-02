import { test } from "node:test";
import assert from "node:assert/strict";
import type { TripFocus } from "@mirror-dashboard/shared";
import { fareChange, focusDates, focusParty, focusStatus } from "../src/travel/focusText";

const flights = [{ pricePerPerson: 724.59 }, { pricePerPerson: 900 }] as TripFocus["flights"];
const trip = { datesPassed: false, error: null, waiting: false, checkedAt: "2027-01-02T14:05:00" } as TripFocus;
const now = new Date("2027-01-02T18:00:00");

test("dates and party read as a sentence", () => {
  assert.equal(focusDates({ startDate: "2027-03-12", endDate: "2027-03-19" }), "Fri, Mar 12 to Fri, Mar 19");
  assert.equal(focusParty({ adults: 1, children: 0 }), "1 adult");
  assert.equal(focusParty({ adults: 2, children: 2 }), "2 adults and 2 children");
});

test("the fare line only appears when the lowest fare moved", () => {
  const at = "2026-12-30T12:00:00";
  assert.equal(fareChange({ flights, previousFare: null }), null);
  assert.equal(fareChange({ flights: [], previousFare: { at, price: 700 } }), null);
  assert.equal(fareChange({ flights, previousFare: { at, price: 764.59 } }), "Down $40 from $765 on Dec 30");
  assert.equal(fareChange({ flights, previousFare: { at, price: 700 } }), "Up $25 from $700 on Dec 30");
});

test("the status says what is happening before when it was checked", () => {
  assert.equal(focusStatus(trip, now), "Checked today at 2:05 pm");
  assert.match(focusStatus({ ...trip, checkedAt: "2027-01-01T09:00:00" }, now), /Fri, Jan 1 at 9:00 am/);
  assert.match(focusStatus({ ...trip, waiting: true, checkedAt: null }, now), /first results/);
  assert.match(focusStatus({ ...trip, waiting: true, error: "x" }, now), /didn't finish/);
  assert.match(focusStatus({ ...trip, datesPassed: true }, now), /passed/);
});
