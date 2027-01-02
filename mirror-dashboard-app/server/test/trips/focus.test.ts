import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

// Point the app at a throwaway database before anything imports config.ts.
const dir = mkdtempSync(path.join(tmpdir(), "focus-"));
process.env.DATABASE_PATH = path.join(dir, "test.sqlite");
const { getDb } = await import("../../src/db.js");
const f = await import("../../src/services/trips/focus.js");

test.after(async () => {
  await (await getDb()).close();
  rmSync(dir, { recursive: true, force: true });
});

const trip = { destination: "Portugal", startDate: "2099-05-01", endDate: "2099-05-08", adults: 2, children: 1 };
const leg = { departs: "9:00 AM", arrives: "1:00 PM", duration: "4h", stops: "Nonstop" };
const flight = (pricePerPerson: number) => ({ airline: "Air", from: "AAA", to: "BBB", out: leg, back: leg, pricePerPerson });
const stay = { id: "123", name: "Inn", place: "Lisbon", nightlyPrice: 100, totalPrice: 800, guestRating: 9, reviews: 10 };
const fact = { title: "Entry", detail: "No visa.", sourceUrl: "https://travel.state.gov/x" };
const idea = (name: string) => ({ name, place: "North", detail: "Nice.", photoQuery: name, sourceUrl: "https://example.org/a" });
const found = (price: number, ideas: string[]) => f.cleanResearch({ summary: "Good.", flights: [flight(price)], stays: [stay], mustKnow: [fact], ideas: ideas.map(idea) })!;
const noPhoto = async () => null;

test("a trip needs a place and sensible dates", () => {
  assert.match(String(f.cleanFocus({ ...trip, destination: " " })), /where/i);
  assert.match(String(f.cleanFocus({ ...trip, endDate: "soon" })), /dates/);
  assert.match(String(f.cleanFocus({ ...trip, startDate: "2020-01-01" })), /after today/);
  assert.match(String(f.cleanFocus({ ...trip, endDate: trip.startDate })), /nights/);
  assert.equal((f.cleanFocus(trip) as { travelers: { children: number } }).travelers.children, 1);
});

test("a look is due at first, when asked for, twice a day, and an hour after a failure", () => {
  const now = new Date("2098-01-01T12:00:00Z");
  const row = { start_date: "2099-05-01", requested_at: null, attempted_at: null, last_error: null };
  const ago = (minutes: number) => new Date(now.getTime() - minutes * 60_000).toISOString();
  assert.equal(f.isDue(row, now), true);
  assert.equal(f.isDue({ ...row, attempted_at: ago(60) }, now), false);
  assert.equal(f.isDue({ ...row, attempted_at: ago(60), requested_at: ago(1) }, now), true);
  assert.equal(f.isDue({ ...row, attempted_at: ago(721) }, now), true);
  assert.equal(f.isDue({ ...row, attempted_at: ago(30), last_error: "x" }, now), false);
  assert.equal(f.isDue({ ...row, attempted_at: ago(61), last_error: "x" }, now), true);
  assert.equal(f.isDue({ ...row, start_date: "2097-01-01" }, now), false);
});

test("nothing to look up until a trip is chosen", async () => {
  assert.equal(await f.getFocus(), null);
  assert.deepEqual(await f.focusRequest(), { due: false });
});

test("results show with links, ideas build up, and the last different fare is kept", async () => {
  await f.setFocus(f.cleanFocus(trip) as never);
  const errand = await f.focusRequest(new Date(), async () => ({ title: "Portugal - Level 1", text: "Exercise normal precautions.", link: "https://travel.state.gov/pt" }));
  assert.ok(errand.due);
  assert.match(errand.prompt, /Portugal - Level 1[\s\S]*Exercise normal/);
  const later = (hours: number) => new Date(Date.now() + hours * 3_600_000);
  assert.equal(await f.saveFocusCheck(errand.key, { research: found(500, ["Porto"]) }, later(1), noPhoto), true);
  assert.equal(await f.saveFocusCheck(errand.key, { research: found(450, ["Sintra", "porto"]) }, later(2), noPhoto), true);

  const view = (await f.getFocus(later(3)))!;
  assert.equal(view.waiting, false);
  assert.equal(view.flights[0].pricePerPerson, 450);
  assert.equal(view.previousFare?.price, 500);
  assert.deepEqual(view.ideas.map((entry) => entry.name), ["Sintra", "porto"]);
  assert.equal(view.stays[0].link, "https://www.expedia.com/h123.Hotel-Information?chkin=2099-05-01&chkout=2099-05-08&rm1=a2:c8");
});

test("the advisory is the destination's own, as plain text, and a feed that is down is not an error", async () => {
  const feed = (body: unknown) => (async () => new Response(JSON.stringify(body))) as unknown as typeof fetch;
  const entries = [{ Title: "Spain - Level 2: x", Link: "https://s", Summary: "no" }, { Title: "Portugal - Level 1: y", Link: "https://p", Summary: "<p>Stay&nbsp;alert.</p>" }];
  assert.deepEqual(await f.officialAdvisory("Porto, Portugal", feed(entries)), { title: "Portugal - Level 1: y", text: "Stay alert.", link: "https://p" });
  assert.equal(await f.officialAdvisory("Atlantis", feed(entries)), null);
  assert.equal(await f.officialAdvisory("Spain", (async () => { throw new Error("down"); }) as never), null);
});

test("a failed look keeps the last results and says so", async () => {
  const key = "portugal|2099-05-01|2099-05-08|2a1c";
  assert.equal(await f.saveFocusCheck(key, { error: "usage limit" }), true);
  const view = (await f.getFocus())!;
  assert.equal(view.error, "usage limit");
  assert.equal(view.flights.length, 1);
});

test("new dates drop the old prices but keep the ideas, and late results for the old trip are refused", async () => {
  await f.setFocus(f.cleanFocus({ ...trip, startDate: "2099-06-01", endDate: "2099-06-05" }) as never);
  const view = (await f.getFocus())!;
  assert.deepEqual([view.flights.length, view.stays.length, view.checkedAt, view.error, view.waiting], [0, 0, null, null, true]);
  assert.equal(view.ideas.length, 2);
  assert.equal(await f.saveFocusCheck("portugal|2099-05-01|2099-05-08|2a1c", { research: found(1, []) }, new Date(), noPhoto), false);
});

test("incomplete or unsafe entries are dropped, and an empty answer is no answer", () => {
  const clean = f.cleanResearch({
    flights: [flight(0), { ...flight(300), from: "Miami" }, flight(300)],
    stays: [{ ...stay, id: "1/../x" }, stay],
    mustKnow: [{ ...fact, sourceUrl: "javascript:alert(1)" }, fact],
    ideas: [{ ...idea("A"), sourceUrl: "http://plain" }]
  })!;
  assert.deepEqual([clean.flights.length, clean.stays.length, clean.mustKnow.length, clean.ideas[0].sourceUrl], [1, 1, 1, null]);
  assert.equal(f.cleanResearch({ ideas: [idea("A")] }), null);
  assert.equal(f.cleanResearch(null), null);
});
