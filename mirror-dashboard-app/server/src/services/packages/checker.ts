import type { GmailConnection } from "@mirror-dashboard/shared";
import type { ReadableEmail } from "../gmail/mime.js";
import { decide, type Decision } from "./apply.js";
import { ClaudeKeyError, toPackageUpdate, type PackageUpdate } from "./extract.js";
import { shippingQuery } from "./query.js";
import type * as Store from "./store.js";

export const MAX_EMAILS_PER_CHECK = 50;
/** The most Gmail lists in one search. Listing is cheap; reading each email is not. */
export const MAX_EMAILS_LISTED = 500;
export const MAX_ATTEMPTS = 3;

export type CheckerDeps = {
  connection: () => Promise<GmailConnection>;
  search: (query: string, max: number) => Promise<string[]>;
  read: (id: string) => Promise<ReadableEmail>;
  /** Null when the PC reads the emails: a check then only queues them (see applyReadEmails). */
  extract: ((email: ReadableEmail) => Promise<PackageUpdate>) | null;
  savePhoto: (url: string) => Promise<string | null>;
  removePhoto: (url: string) => Promise<void>;
  store: Pick<typeof Store,
    "allPackages" | "createPackage" | "updatePackage" | "setPhoto" | "deletePackage" | "addEvent"
    | "emailRecord" | "pendingEmailIds" | "recordEmail" | "cleanup" | "queueEmail" | "queuedEmails" | "queuedEmailIds">;
  recordCheck: (result: { checkedAt: string | null; error: string | null }) => Promise<void>;
  now: () => Date;
};

export type CheckResult = { ran: boolean; processed: number; error: string | null };

function message(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

async function applyDecision(decision: Decision, deps: CheckerDeps): Promise<{ outcome: Store.EmailOutcome; packageId: number | null }> {
  const now = deps.now();
  switch (decision.kind) {
    case "skip":
      return { outcome: "skipped", packageId: null };
    case "hidden":
      return { outcome: "hidden", packageId: decision.packageId };
    case "delete": {
      const photo = await deps.store.deletePackage(decision.packageId);
      if (photo) await deps.removePhoto(photo);
      return { outcome: "package", packageId: null };
    }
    case "create": {
      const photo = decision.photoUrl ? await deps.savePhoto(decision.photoUrl) : null;
      const id = await deps.store.createPackage(decision.fields, photo, now);
      if (decision.event) await deps.store.addEvent(id, decision.event, now);
      return { outcome: "package", packageId: id };
    }
    case "update": {
      await deps.store.updatePackage(decision.packageId, decision.fields, now);
      if (decision.photoUrl) {
        const photo = await deps.savePhoto(decision.photoUrl);
        if (photo) await deps.store.setPhoto(decision.packageId, photo);
      }
      if (decision.event) await deps.store.addEvent(decision.packageId, decision.event, now);
      return { outcome: "package", packageId: decision.packageId };
    }
  }
}

/** One check: search, read and extract each new email, apply it, then clean up. */
export async function runCheck(deps: CheckerDeps): Promise<CheckResult> {
  // Old packages and photos are tidied even while Gmail is disconnected, so a
  // wall nobody logs into cannot grow without bound.
  for (const photo of await deps.store.cleanup(deps.now())) await deps.removePhoto(photo);
  const connection = await deps.connection();
  if (connection.status !== "connected") return { ran: false, processed: 0, error: null };
  const startedAt = deps.now().toISOString();
  let found: string[];
  try {
    found = await deps.search(shippingQuery(connection.lastCheckedAt, deps.now()), MAX_EMAILS_LISTED);
  } catch (error) {
    await deps.recordCheck({ checkedAt: null, error: `Gmail search failed: ${message(error)}` });
    return { ran: true, processed: 0, error: message(error) };
  }
  // Gmail lists newest first; apply oldest first so later news wins. Earlier failures get another go.
  const queued = deps.extract ? new Set<string>() : await deps.store.queuedEmailIds();
  const unseen: string[] = [];
  for (const id of [...found].reverse()) if (!(await deps.store.emailRecord(id))) unseen.push(id);
  const ids = [...new Set([...(await deps.store.pendingEmailIds()), ...unseen.slice(0, MAX_EMAILS_PER_CHECK)])];
  let processed = 0;
  for (const id of ids) {
    const previous = await deps.store.emailRecord(id);
    if (previous && previous.outcome !== "pending") continue;
    if (queued.has(id)) continue;
    const attempts = (previous?.attempts ?? 0) + 1;
    let email: ReadableEmail;
    let update: PackageUpdate;
    try {
      email = await deps.read(id);
      if (!deps.extract) {
        // Read from Gmail but not by Claude yet, so no try is used up.
        await deps.store.queueEmail(email, attempts - 1);
        processed += 1;
        continue;
      }
      update = await deps.extract(email);
    } catch (error) {
      // A rejected key fails every email the same way: stop, keep them all waiting, and say why.
      if (error instanceof ClaudeKeyError) {
        const reason = "Claude refused the dashboard's API key, so shipping emails wait unread until ANTHROPIC_API_KEY is replaced.";
        await deps.recordCheck({ checkedAt: null, error: reason });
        console.error(`Package check stopped: ${message(error)}`);
        return { ran: true, processed, error: reason };
      }
      await deps.store.recordEmail({ gmailId: id, packageId: null, receivedAt: startedAt, subject: null, outcome: attempts >= MAX_ATTEMPTS ? "failed" : "pending", attempts });
      console.error(`Package email ${id} not read (attempt ${attempts}): ${message(error)}`);
      continue;
    }
    await applyEmail(email, update, attempts, deps);
    processed += 1;
  }
  // More new mail than one check reads: leave the watermark where it is, so the
  // next check carries on with the oldest email not yet recorded.
  const truncated = unseen.length > MAX_EMAILS_PER_CHECK || found.length >= MAX_EMAILS_LISTED;
  await deps.recordCheck({ checkedAt: truncated ? null : startedAt, error: null });
  return { ran: true, processed, error: null };
}

async function applyEmail(email: ReadableEmail, update: PackageUpdate, attempts: number, deps: CheckerDeps) {
  const decision = decide(update, await deps.store.allPackages(), email.receivedAt, deps.now());
  const result = await applyDecision(decision, deps);
  await deps.store.recordEmail({ gmailId: email.id, packageId: result.packageId, receivedAt: email.receivedAt, subject: email.subject || null, outcome: result.outcome, attempts });
}

/** What the PC's reader found in one queued email: the form Claude filled in, or nothing if it could not read it. */
export type ReadResult = { id: string; update?: unknown };

/**
 * Applies what the PC read, oldest email first as a check would, so later news
 * wins. The form is checked here exactly as the Pi's own answer would be.
 * An email the PC could not read uses up one of its tries.
 */
export async function applyReadEmails(results: ReadResult[], deps: CheckerDeps): Promise<{ applied: number; failed: number; ignored: number }> {
  const waiting = await deps.store.queuedEmails(1000);
  const byId = new Map(results.map((result) => [result.id, result]));
  const counts = { applied: 0, failed: 0, ignored: results.length };
  for (const email of waiting) {
    const result = byId.get(email.id);
    if (!result) continue;
    counts.ignored -= 1;
    const attempts = ((await deps.store.emailRecord(email.id))?.attempts ?? 0) + 1;
    if (result.update === undefined || result.update === null) {
      await deps.store.recordEmail({ gmailId: email.id, packageId: null, receivedAt: email.receivedAt, subject: email.subject || null, outcome: attempts >= MAX_ATTEMPTS ? "failed" : "pending", attempts });
      counts.failed += 1;
      continue;
    }
    await applyEmail(email, toPackageUpdate(result.update, email.imageUrls), attempts, deps);
    counts.applied += 1;
  }
  return counts;
}

let running: Promise<CheckResult> | null = null;

/** One check at a time: asking while one runs returns that one. */
export function checkOnce(deps: CheckerDeps): Promise<CheckResult> {
  if (!running) {
    running = runCheck(deps).finally(() => {
      running = null;
    });
  }
  return running;
}

/** First check 30 seconds after start-up, then every `minutes`. */
export function startPackageChecker(makeDeps: () => CheckerDeps, minutes: number): void {
  const tick = () => {
    checkOnce(makeDeps()).catch((error) => console.error("Package check failed:", message(error)));
  };
  setTimeout(tick, 30_000).unref?.();
  setInterval(tick, minutes * 60_000).unref?.();
}
