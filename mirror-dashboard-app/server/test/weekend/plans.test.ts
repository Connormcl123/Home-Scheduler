import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

// Point the app at a throwaway database before anything imports config.ts.
const dir = mkdtempSync(path.join(tmpdir(), "weekend-"));
process.env.DATABASE_PATH = path.join(dir, "test.sqlite");
process.env.WEEKEND_FEED_URL = "https://api.github.com/repos/example/home/contents/weekend-feed/latest.json?ref=weekend-feed";
process.env.WEEKEND_FEED_TOKEN = "feed-token";
const { getDb } = await import("../../src/db.js");
const w = await import("../../src/services/weekendPlans.js");
const page = await import("../../src/services/weekendPage.js");

test.after(async () => {
  await (await getDb()).close();
  rmSync(dir, { recursive: true, force: true });
});

function raw(extra: Record<string, unknown> = {}) {
  return {
    id: "2027-01-02-manatees",
    kind: "family",
    emoji: "🐟",
    title: "Manatee morning",
    pitch: "Cool mornings bring manatees in close, and the market has breakfast.",
    steps: ["Breakfast at the farmers market", "Walk to the Manatee Center", "Spot manatees from the boardwalk"],
    start: "2027-01-02T09:00:00-05:00",
    end: "2027-01-02T12:30:00-05:00",
    place: "Downtown Fort Pierce",
    address: "480 N Indian River Dr, Fort Pierce, FL 34950",
    cost: "$3 a grown-up, little ones free",
    weather: "",
    link: "https://manateecenter.org/plan-your-visit/",
    ...extra
  };
}

test("a plan needs an id, a title, a place and a sensible length", () => {
  assert.ok(w.cleanPlan(raw()));
  assert.equal(w.cleanPlan(raw({ id: "../x" })), null);
  assert.equal(w.cleanPlan(raw({ title: "" })), null);
  assert.equal(w.cleanPlan(raw({ end: "2027-01-02T09:10:00-05:00" })), null, "too short");
  assert.equal(w.cleanPlan(raw({ end: "2027-01-04T09:00:00-05:00" })), null, "too long");
  assert.equal(w.cleanPlan(raw({ start: "soon" })), null);
});

test("links must be https and steps are trimmed to four", () => {
  const plan = w.cleanPlan(raw({ link: "javascript:alert(1)", videoUrl: "http://x.test/a.mp4", steps: ["a", "b", "c", "d", "e", 7] }))!;
  assert.equal(plan.link, "");
  assert.equal(plan.videoSource, null);
  assert.deepEqual(plan.steps, ["a", "b", "c", "d"]);
  assert.equal(w.cleanPlan(raw({ kind: "date", emoji: "" }))!.emoji, "💕");
});

test("the newest plan still ahead is current, and saving again keeps its link", async () => {
  const saved = await w.saveWeekendPlan(w.cleanPlan(raw())!, new Date("2026-12-31T13:00:00Z"));
  const again = await w.saveWeekendPlan(w.cleanPlan(raw({ title: "Manatee morning, again" }))!, new Date("2026-12-31T14:00:00Z"));
  assert.equal(again.phoneUrl, saved.phoneUrl);
  assert.equal(again.title, "Manatee morning, again");
  assert.equal((await w.currentWeekendPlan(new Date("2027-01-01T12:00:00Z")))?.id, saved.id);
  assert.equal(await w.currentWeekendPlan(new Date("2027-01-03T12:00:00Z")), null, "gone once it's over");
});

test("adding to the wall's calendar happens once", async () => {
  const first = await w.addWeekendPlanToCalendar("2027-01-02-manatees");
  const second = await w.addWeekendPlanToCalendar("2027-01-02-manatees");
  assert.ok(first?.calendarEventId);
  assert.equal(second?.calendarEventId, first?.calendarEventId);
  const db = await getDb();
  const count = await db.get<{ n: number }>("SELECT COUNT(*) AS n FROM local_calendar_events");
  assert.equal(count?.n, 1);
  assert.equal(await w.addWeekendPlanToCalendar("missing"), null);
});

test("the phone link finds the plan, and a guessed one doesn't", async () => {
  const plan = (await w.weekendPlanById("2027-01-02-manatees"))!;
  const token = plan.phoneUrl.split("/").pop()!;
  assert.equal((await w.weekendPlanByToken(token))?.id, plan.id);
  assert.equal(await w.weekendPlanByToken("nope"), null);
});

test("the calendar file and Google link carry the times in UTC", async () => {
  const plan = (await w.weekendPlanById("2027-01-02-manatees"))!;
  const ics = page.weekendIcs(plan, new Date("2026-12-31T13:00:00Z"));
  assert.match(ics, /DTSTART:20270102T140000Z\r\n/);
  assert.match(ics, /DTEND:20270102T173000Z\r\n/);
  assert.match(ics, /LOCATION:480 N Indian River Dr\\, Fort Pierce\\, FL 34950/);
  assert.ok(ics.split("\r\n").every((line) => Buffer.byteLength(line) <= 75), "lines are folded");
  const google = new URL(page.googleCalendarUrl(plan));
  assert.equal(google.searchParams.get("dates"), "20270102T140000Z/20270102T173000Z");
  assert.equal(page.whenText(plan, "America/New_York"), "Saturday, Jan 2, 9:00 AM to 12:30 PM");
});

test("the phone page escapes what it shows", () => {
  const html = page.weekendPage({ ...w.cleanPlan(raw({ title: "<script>x</script>" }))!, videoUrl: null, posterUrl: null, calendarEventId: null, phoneUrl: "", createdAt: "" }, "abcdefghijkl");
  assert.ok(!html.includes("<script>x"));
  assert.ok(html.includes("/weekend/abcdefghijkl/event.ics"));
});

test("the feed is read with its token and its plan saved", async () => {
  const seen: Array<{ url: string; auth: string | null }> = [];
  const fakeFetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const headers = new Headers(init?.headers);
    seen.push({ url: String(input), auth: headers.get("authorization") });
    return new Response(JSON.stringify({ plan: raw({ id: "2027-01-09-beach", title: "Beach picnic", start: "2027-01-09T10:00:00-05:00", end: "2027-01-09T13:00:00-05:00" }) }), { status: 200 });
  }) as typeof fetch;
  const saved = await w.checkWeekendFeed(fakeFetch);
  assert.equal(saved?.id, "2027-01-09-beach");
  assert.equal(seen[0].auth, "Bearer feed-token");
  assert.equal(w.planFromFeed({ nothing: true }), null);
});
