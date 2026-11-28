import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

// Point the app at a throwaway database before anything imports config.ts.
const dir = mkdtempSync(path.join(tmpdir(), "suggestions-"));
process.env.DATABASE_PATH = path.join(dir, "test.sqlite");
const { getDb } = await import("../../src/db.js");
const s = await import("../../src/services/suggestions.js");

test.after(async () => {
  await (await getDb()).close();
  rmSync(dir, { recursive: true, force: true });
});

function idea(id: string, extra: Record<string, unknown> = {}) {
  return {
    id, headline: `Story ${id}`, why: "Everyone is talking about it", videoTitle: `Video ${id}`, channel: "News",
    videoUrl: `https://www.youtube.com/watch?v=${id}`, thumbnailUrl: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`, ...extra
  };
}

test("replace stores ideas as open", async () => {
  await s.replaceSuggestions(["a1", "b2", "c3"].map((id) => s.cleanIdea(idea(id))!));
  const list = await s.listSuggestions();
  assert.equal(list.length, 3);
  assert.ok(list.every((row) => row.status === "open"));
});

test("pick only moves open to picked", async () => {
  assert.equal(await s.pickSuggestion("a1"), true);
  assert.equal(await s.pickSuggestion("a1"), false);
  assert.equal((await s.listSuggestions()).find((row) => row.id === "a1")?.status, "picked");
  assert.equal(await s.pickSuggestion("nope"), false);
});

test("replace keeps picked and clipping rows", async () => {
  await s.replaceSuggestions(["d4", "e5", "f6"].map((id) => s.cleanIdea(idea(id))!));
  const list = await s.listSuggestions();
  assert.deepEqual(list.map((row) => row.id).sort(), ["a1", "d4", "e5", "f6"]);
  assert.equal(list.find((row) => row.id === "a1")?.status, "picked");
  // listed first, so the wall's three-row card still shows how the tap went
  assert.equal(list[0].id, "a1");
});

test("status updates and rejects unknown values", async () => {
  assert.equal(await s.setSuggestionStatus("a1", "sent"), true);
  assert.equal((await s.listSuggestions()).find((row) => row.id === "a1")?.status, "sent");
  assert.equal(await s.setSuggestionStatus("a1", "nonsense"), false);
  assert.equal(await s.setSuggestionStatus("nope", "sent"), false);
});

test("cleanIdea caps text and refuses non-https", () => {
  assert.equal(s.cleanIdea(idea("g7", { headline: "x".repeat(200) }))?.headline.length, 60);
  assert.equal(s.cleanIdea(idea("g7", { why: "y".repeat(200) }))?.why.length, 90);
  assert.equal(s.cleanIdea(idea("g7", { videoUrl: "javascript:x" })), null);
  assert.equal(s.cleanIdea(idea("g7", { thumbnailUrl: "http://plain.example/x.jpg" })), null);
  assert.equal(s.cleanIdea(idea("../x")), null);
  assert.equal(s.cleanIdea(idea("g7", { headline: "  " })), null);
  assert.equal(s.cleanIdea("nope"), null);
});
