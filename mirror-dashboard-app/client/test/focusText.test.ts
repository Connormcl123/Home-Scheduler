import { test } from "node:test";
import assert from "node:assert/strict";
import type { TripFocus } from "@mirror-dashboard/shared";
import { advisoryLevel, cheapestByTown, daysToGo, factKind, fareChange, isCheapest, focusDates, focusParty, focusStatus, photoOfTheDay, stopCities } from "../src/travel/focusText";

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

test("days to go count calendar days whatever the hour", () => {
  assert.equal(daysToGo("2027-03-12", new Date("2027-01-02T23:30:00")), 69);
  assert.equal(daysToGo("2027-01-03", new Date("2027-01-02T00:10:00")), 1);
});

test("stops become cities along the route", () => {
  assert.deepEqual(stopCities("Nonstop"), []);
  assert.deepEqual(stopCities("1 stop in Panama City"), ["Panama City"]);
  assert.deepEqual(stopCities("2 stops in Philadelphia, Miami"), ["Philadelphia", "Miami"]);
});

test("only the lowest of several fares is marked cheapest", () => {
  const fare = (pricePerPerson: number) => ({ pricePerPerson }) as TripFocus["flights"][number];
  const [low, high] = [fare(500), fare(700)];
  assert.equal(isCheapest(low, [low, high]), true);
  assert.equal(isCheapest(high, [low, high]), false);
  assert.equal(isCheapest(low, [low]), false);
});

test("the top photo changes each day and skips ideas without one", () => {
  const trip = { startDate: "2027-03-12", ideas: [{ imageUrl: "a" }, { imageUrl: null }, { imageUrl: "b" }] } as TripFocus;
  const photos = [1, 2].map((d) => photoOfTheDay(trip, new Date(2027, 0, d, 9)));
  assert.deepEqual([...photos].sort(), ["a", "b"]);
  assert.equal(photoOfTheDay({ ...trip, ideas: [] }, new Date()), null);
});

test("each town shows its cheapest stay, cheapest town first", () => {
  const stay = (name: string, place: string, nightlyPrice: number) => ({ name, place, nightlyPrice }) as TripFocus["stays"][number];
  assert.deepEqual(cheapestByTown([stay("A", "North", 200), stay("B", "North", 150), stay("C", "South", 90)]).map((s) => s.name), ["C", "B"]);
});

test("facts get the advisory level and a fitting picture", () => {
  assert.equal(advisoryLevel("Level 3: Reconsider Travel"), 3);
  assert.equal(advisoryLevel("Visa needed"), null);
  assert.deepEqual(["Visa needed before you fly", "Health: malaria", "Bring small US cash", "Nonstops from Miami", "Airport and road safety", "Language"].map(factKind),
    ["entry", "health", "money", "flights", "safety", "other"]);
});
