import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

// Point the app at a throwaway database before anything imports config.ts.
const dir = mkdtempSync(path.join(tmpdir(), "travel-"));
process.env.DATABASE_PATH = path.join(dir, "test.sqlite");
process.env.TRAVEL_DEALS_WRITER = "pc";
const { getDb } = await import("../../src/db.js");
const t = await import("../../src/services/travelDeals.js");

test.after(async () => {
  await (await getDb()).close();
  rmSync(dir, { recursive: true, force: true });
});

function idea(destination: string, extra: Record<string, unknown> = {}) {
  return {
    destination, country: "USA", headline: "Go here", hook: "Worth it.", emoji: "x", bestMonths: "May", tripLength: "Long weekend",
    estCost: "$900", photoQuery: destination, overview: "Nice.", highlights: ["Walk"], itinerary: [{ day: "1", plan: "Arrive" }],
    stay: "Inn", gettingThere: "Drive", familyTip: "Snacks", budgetBreakdown: [{ label: "Food", amount: "$200" }], ...extra
  };
}

test("before the first batch the wall says when the PC sends one, with nothing to refresh", async () => {
  const empty = await t.listTravelDeals();
  assert.equal(empty.status, "empty");
  assert.equal(empty.canRefresh, false);
  assert.match(empty.reason ?? "", /Monday, Wednesday and Friday/);
  assert.equal((await t.travelDealRequest("2027-01-04")).latest, null);
});

test("a batch from the PC is saved, and the next request names it and avoids repeats", async () => {
  const deals = t.cleanDeals([idea("Savannah"), idea("Boone")])!;
  const saved = await t.saveTravelDeals(deals, "2027-01-04", async (query) => `https://photo/${query}`);
  assert.deepEqual(saved.deals.map((deal) => [deal.destination, deal.imageUrl]), [["Savannah", "https://photo/Savannah"], ["Boone", "https://photo/Boone"]]);
  assert.equal(saved.deals[0].detail.itinerary[0].plan, "Arrive");
  const request = await t.travelDealRequest("2027-01-06");
  assert.equal(request.latest, "2027-01-04");
  assert.match(request.prompt, /Do not repeat these recent suggestions: .*Savannah/);
});

test("an incomplete batch is refused whole", () => {
  assert.equal(t.cleanDeals(undefined), null);
  assert.equal(t.cleanDeals([]), null);
  assert.equal(t.cleanDeals([idea("Savannah"), idea("")]), null);
  assert.equal(t.cleanDeals([idea("Savannah", { highlights: "Walk" })]), null);
  assert.equal(t.cleanDeals([idea("Savannah", { itinerary: [{ day: "1" }] })]), null);
  assert.equal(t.cleanDeals([null]), null);
});
