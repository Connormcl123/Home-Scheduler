import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type { GmailConnection } from "@mirror-dashboard/shared";
import type { ReadableEmail } from "../../src/services/gmail/mime.js";
import type { CheckerDeps } from "../../src/services/packages/checker.js";
import type { PackageUpdate } from "../../src/services/packages/extract.js";

const dir = mkdtempSync(path.join(tmpdir(), "packages-checker-"));
process.env.DATABASE_PATH = path.join(dir, "test.sqlite");
const { getDb } = await import("../../src/db.js");
const store = await import("../../src/services/packages/store.js");
const { applyReadEmails, checkOnce, runCheck } = await import("../../src/services/packages/checker.js");

test.after(async () => {
  await (await getDb()).close();
  rmSync(dir, { recursive: true, force: true });
});

const now = new Date("2026-09-15T16:00:00.000Z");
const connected: GmailConnection = { configured: true, status: "connected", email: "family@example.com", lastCheckedAt: null, lastError: null };

function mail(id: string, receivedAt: string): ReadableEmail {
  return { id, from: "shipment-tracking@amazon.com", subject: `Subject ${id}`, receivedAt, text: "text", imageUrls: [] };
}

function update(overrides: Partial<PackageUpdate> = {}): PackageUpdate {
  return { isShipmentUpdate: true, store: "Amazon", item: "Kids' sneakers", imageUrl: null, carrier: null, trackingNumber: null, orderNumber: "112-1", status: "ordered", arrivalStart: null, arrivalEnd: null, issue: null, ...overrides };
}

function harness(options: { ids: string[]; emails?: Record<string, ReadableEmail>; updates?: Record<string, PackageUpdate | Error>; connection?: GmailConnection; searchError?: Error; pc?: boolean }) {
  const calls = { searches: [] as string[], extracted: [] as string[], checks: [] as Array<{ checkedAt: string | null; error: string | null }>, removed: [] as string[], saved: [] as string[] };
  const deps: CheckerDeps = {
    connection: async () => options.connection ?? connected,
    search: async (query) => {
      calls.searches.push(query);
      if (options.searchError) throw options.searchError;
      return [...options.ids];
    },
    read: async (id) => options.emails?.[id] ?? mail(id, now.toISOString()),
    extract: options.pc ? null : async (email) => {
      calls.extracted.push(email.id);
      const result = options.updates?.[email.id] ?? update({ isShipmentUpdate: false, status: null });
      if (result instanceof Error) throw result;
      return result;
    },
    savePhoto: async (url) => { calls.saved.push(url); return "/media/photo.jpg"; },
    removePhoto: async (url) => { calls.removed.push(url); },
    store,
    recordCheck: async (result) => { calls.checks.push(result); },
    now: () => now
  };
  return { deps, calls };
}

async function reset() {
  const db = await getDb();
  await db.exec("DELETE FROM package_events; DELETE FROM package_emails; DELETE FROM packages;");
}

test("nothing happens until Gmail is connected", async () => {
  await reset();
  const { deps, calls } = harness({ ids: ["m1"], connection: { ...connected, status: "needs_reconnect" } });
  assert.deepEqual(await runCheck(deps), { ran: false, processed: 0, error: null });
  assert.deepEqual(calls.searches, []);
});

test("emails are applied oldest first, and never twice", async () => {
  await reset();
  const { deps, calls } = harness({
    ids: ["m2", "m1"],
    emails: { m1: mail("m1", "2026-09-15T10:00:00.000Z"), m2: mail("m2", "2026-09-15T11:00:00.000Z") },
    updates: { m1: update(), m2: update({ status: "shipped", trackingNumber: "1Z9", imageUrl: "https://img.example/shoe.jpg" }) }
  });
  assert.deepEqual(await runCheck(deps), { ran: true, processed: 2, error: null });
  assert.deepEqual(calls.extracted, ["m1", "m2"]);
  assert.ok(calls.searches[0].startsWith("newer_than:14d "));
  const packages = await store.allPackages();
  assert.equal(packages.length, 1);
  assert.equal(packages[0].status, "shipped");
  assert.equal(packages[0].trackingNumber, "1Z9");
  assert.equal(packages[0].imageUrl, "/media/photo.jpg");
  assert.deepEqual(calls.saved, ["https://img.example/shoe.jpg"]);
  assert.deepEqual(await store.emailRecord("m1"), { outcome: "package", attempts: 1 });
  assert.deepEqual(calls.checks, [{ checkedAt: now.toISOString(), error: null }]);
  assert.equal((await runCheck(deps)).processed, 0);
  assert.deepEqual(calls.extracted, ["m1", "m2"]);
});

test("mail that is not a shipment is recorded as skipped", async () => {
  await reset();
  const { deps } = harness({ ids: ["ad"] });
  await runCheck(deps);
  assert.deepEqual(await store.emailRecord("ad"), { outcome: "skipped", attempts: 1 });
  assert.equal((await store.allPackages()).length, 0);
});

test("an email that cannot be read is retried up to three times, even when the search no longer finds it", async () => {
  await reset();
  const failing = { f1: new Error("Claude timeout") };
  await runCheck(harness({ ids: ["f1"], updates: failing }).deps);
  assert.deepEqual(await store.emailRecord("f1"), { outcome: "pending", attempts: 1 });
  const later = harness({ ids: [], updates: failing });
  await runCheck(later.deps);
  assert.deepEqual(await store.emailRecord("f1"), { outcome: "pending", attempts: 2 });
  await runCheck(later.deps);
  assert.deepEqual(await store.emailRecord("f1"), { outcome: "failed", attempts: 3 });
  await runCheck(later.deps);
  assert.deepEqual(later.calls.extracted, ["f1", "f1"]);
});

test("a failed search keeps the last check time and reports the error", async () => {
  await reset();
  const { deps, calls } = harness({ ids: [], searchError: new Error("Gmail answered 503.") });
  const result = await runCheck(deps);
  assert.equal(result.error, "Gmail answered 503.");
  assert.deepEqual(calls.checks, [{ checkedAt: null, error: "Gmail search failed: Gmail answered 503." }]);
});

test("clean-up after a check removes photos of packages it deletes", async () => {
  await reset();
  await store.createPackage({ store: "Amazon", item: "Old", carrier: null, trackingNumber: null, orderNumber: null, status: "delivered", arrivalStart: null, arrivalEnd: null, issue: null, deliveredAt: "2026-09-01T12:00:00.000Z", lastEmailAt: "2026-09-01T12:00:00.000Z" }, "/media/old.jpg", now);
  const { deps, calls } = harness({ ids: [] });
  await runCheck(deps);
  assert.deepEqual(calls.removed, ["/media/old.jpg"]);
});

test("a long backlog is read oldest first over several checks, and only then does the watermark move", async () => {
  await reset();
  const ids = Array.from({ length: 120 }, (_, i) => `m${120 - i}`); // newest first, as Gmail lists them
  const { deps, calls } = harness({ ids });
  await runCheck(deps);
  assert.deepEqual(calls.extracted, Array.from({ length: 50 }, (_, i) => `m${i + 1}`));
  await runCheck(deps);
  await runCheck(deps);
  assert.equal(calls.extracted.length, 120);
  assert.equal(new Set(calls.extracted).size, 120);
  assert.deepEqual(calls.checks.map((check) => check.checkedAt), [null, null, now.toISOString()]);
});

test("emails already queued for the PC do not hide older ones that were never read", async () => {
  await reset();
  const newer = Array.from({ length: 50 }, (_, i) => `new${50 - i}`);
  await runCheck(harness({ ids: newer, pc: true }).deps);
  const { deps, calls } = harness({ ids: [...newer, "old2", "old1"], pc: true });
  assert.equal((await runCheck(deps)).processed, 2);
  assert.ok((await store.queuedEmailIds()).has("old1"));
  assert.deepEqual(calls.checks, [{ checkedAt: now.toISOString(), error: null }]);
});

test("a search that hits Gmail's own limit leaves the watermark alone", async () => {
  await reset();
  const ids = Array.from({ length: 500 }, (_, i) => `m${i}`);
  for (const id of ids) await store.recordEmail({ gmailId: id, packageId: null, receivedAt: now.toISOString(), subject: null, outcome: "skipped", attempts: 1 });
  const { deps, calls } = harness({ ids });
  await runCheck(deps);
  assert.deepEqual(calls.checks, [{ checkedAt: null, error: null }]);
});

test("a short page advances the watermark", async () => {
  await reset();
  const { deps, calls } = harness({ ids: ["m1", "m2"] });
  await runCheck(deps);
  assert.deepEqual(calls.checks, [{ checkedAt: now.toISOString(), error: null }]);
});

test("clean-up runs even while Gmail is disconnected", async () => {
  await reset();
  await store.createPackage({ store: "Amazon", item: "Old", carrier: null, trackingNumber: null, orderNumber: null, status: "delivered", arrivalStart: null, arrivalEnd: null, issue: null, deliveredAt: "2026-09-07T12:00:00.000Z", lastEmailAt: "2026-09-07T12:00:00.000Z" }, "/media/old.jpg", now);
  const { deps, calls } = harness({ ids: [], connection: { ...connected, status: "needs_reconnect" } });
  assert.deepEqual(await runCheck(deps), { ran: false, processed: 0, error: null });
  assert.deepEqual(calls.removed, ["/media/old.jpg"]);
});

test("only one check runs at a time", async () => {
  await reset();
  const { deps } = harness({ ids: [] });
  const first = checkOnce(deps);
  assert.equal(checkOnce(deps), first);
  await first;
  const next = checkOnce(deps);
  assert.notEqual(next, first);
  await next;
});

test("a rejected Claude key stops the check without using up any email's tries", async () => {
  await reset();
  const { ClaudeKeyError } = await import("../../src/services/packages/extract.js");
  const { deps, calls } = harness({ ids: ["m2", "m1"], updates: { m1: new ClaudeKeyError("401 invalid x-api-key") } });
  for (let run = 0; run < 4; run++) {
    const result = await runCheck(deps);
    assert.equal(result.processed, 0);
    assert.match(result.error ?? "", /API key/);
  }
  assert.deepEqual(calls.extracted, ["m1", "m1", "m1", "m1"]);
  assert.equal(await store.emailRecord("m1"), null);
  assert.ok(calls.checks.every((check) => check.checkedAt === null), "the watermark stays put");
});

test("when the PC reads the emails, a check only queues them, and twice is still once", async () => {
  await reset();
  const { deps, calls } = harness({ ids: ["m2", "m1"], pc: true, emails: { m1: mail("m1", "2026-09-15T10:00:00.000Z"), m2: mail("m2", "2026-09-15T11:00:00.000Z") } });
  assert.equal((await runCheck(deps)).processed, 2);
  assert.equal((await runCheck(deps)).processed, 0);
  assert.deepEqual(calls.extracted, []);
  assert.deepEqual((await store.queuedEmails(10)).map((email) => email.id), ["m1", "m2"]);
  assert.deepEqual(await store.emailRecord("m1"), { outcome: "pending", attempts: 0 });
});

test("what the PC read is applied oldest first, checked like the Pi's own answer, and leaves the queue", async () => {
  await reset();
  const { deps } = harness({ ids: ["m2", "m1", "ad"], pc: true, emails: { m1: mail("m1", "2026-09-15T10:00:00.000Z"), m2: mail("m2", "2026-09-15T11:00:00.000Z"), ad: mail("ad", "2026-09-15T09:00:00.000Z") } });
  await runCheck(deps);
  const form = { isShipmentUpdate: true, store: "Amazon", item: "Kids' sneakers", imageIndex: -1, carrier: "", trackingNumber: "", orderNumber: "112-1", arrivalStart: "", arrivalEnd: "", issue: "" };
  const outcome = await applyReadEmails([
    { id: "m2", update: { ...form, status: "shipped", trackingNumber: "1Z9" } },
    { id: "m1", update: { ...form, status: "ordered" } },
    { id: "ad", update: { ...form, isShipmentUpdate: false, status: "none" } },
    { id: "stranger", update: form }
  ], deps);
  assert.deepEqual(outcome, { applied: 3, failed: 0, ignored: 1 });
  const [only] = await store.allPackages();
  assert.equal(only.status, "shipped");
  assert.equal(only.trackingNumber, "1Z9");
  assert.equal((await store.emailRecord("ad"))?.outcome, "skipped");
  assert.deepEqual(await store.queuedEmails(10), []);
});

test("an email the PC could not read stays queued until its third try", async () => {
  await reset();
  const { deps } = harness({ ids: ["m1"], pc: true });
  await runCheck(deps);
  for (let attempt = 1; attempt <= 3; attempt++) assert.equal((await applyReadEmails([{ id: "m1" }], deps)).failed, 1);
  assert.deepEqual(await store.emailRecord("m1"), { outcome: "failed", attempts: 3 });
  assert.deepEqual(await store.queuedEmails(10), []);
});
