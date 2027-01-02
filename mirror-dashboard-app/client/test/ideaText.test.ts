import { test } from "node:test";
import assert from "node:assert/strict";
import type { TravelDeal } from "@mirror-dashboard/shared";
import { amountOf, budgetBars, byCost, shortLength, shortPlace, writtenOn } from "../src/travel/ideaText";

test("amounts are read from prices and ranges", () => {
  assert.equal(amountOf("$1,100"), 1100);
  assert.equal(amountOf("$350 to $550"), 550);
  assert.equal(amountOf("Free"), null);
  assert.equal(amountOf(null), null);
});

test("ideas run cheapest first, unpriced last", () => {
  const deal = (destination: string, estCost: string | null) => ({ destination, estCost }) as TravelDeal;
  assert.deepEqual(byCost([deal("A", "$3,000"), deal("B", null), deal("C", "$900")]).map((d) => d.destination), ["C", "A", "B"]);
});

test("names, lengths and dates are shortened for the wall", () => {
  assert.equal(shortPlace("Williamsburg, Virginia"), "Williamsburg");
  assert.equal(shortPlace("Washington, D.C."), "Washington, D.C.");
  assert.equal(shortLength("Long weekend (3 nights)"), "3 nights");
  assert.equal(shortLength("5 days"), "5 days");
  assert.equal(shortLength(null), null);
  assert.equal(writtenOn("2027-01-04"), "Mon, Jan 4");
});

test("budget bars are drawn against the biggest part, or not at all", () => {
  assert.deepEqual(budgetBars([{ label: "Lodging (3 nights)", amount: "$400" }, { label: "Food", amount: "$100" }]),
    [{ label: "Lodging", amount: "$400", share: 1 }, { label: "Food", amount: "$100", share: 0.25 }]);
  assert.equal(budgetBars([{ label: "Food", amount: "varies" }]), null);
  assert.equal(budgetBars([]), null);
});
