import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import type { WeekendPlan, WeekendPlanKind } from "@mirror-dashboard/shared";
import { config } from "../config.js";
import { getDb } from "../db.js";
import { isClipId, looksLike, type ClipFile } from "./clips.js";
import { createLocalCalendarEvent } from "./localCalendar.js";
import { safeFetch } from "./share/safeFetch.js";

/**
 * Weekend ideas. A planner routine picks one fun thing for the family (or a
 * date night) every Monday, Wednesday and Friday. The Pi either fetches it
 * from a feed (the routine runs in the cloud and can't reach the tailnet) or
 * gets it by PUT from the family PC, then Home shows it with a short
 * presentation, a button for the wall's calendar and a QR code for phones.
 */

/** Next to the database, so it moves with it and stays out of git (data/ is ignored). */
export const WEEKEND_DIR = path.join(path.dirname(config.databasePath), "weekend");

/** Older ideas are dropped, with their clips, as new ones arrive. */
const KEEP_PLANS = 12;
const EXTENSION: Record<ClipFile, string> = { video: "mp4", poster: "jpg" };
const MAX_VIDEO_BYTES = 40 * 1024 * 1024;
const MAX_POSTER_BYTES = 2 * 1024 * 1024;

/** What the routine sends; the Pi adds the token, the calendar link and the file addresses. */
export type WeekendPlanInput = Omit<WeekendPlan, "videoUrl" | "posterUrl" | "calendarEventId" | "phoneUrl" | "createdAt"> & {
  videoSource: string | null;
  posterSource: string | null;
};

function text(value: unknown, max: number): string {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : "";
}

function httpsUrl(value: unknown): string {
  if (typeof value !== "string" || value.length > 1000) return "";
  try {
    return new URL(value).protocol === "https:" ? value : "";
  } catch {
    return "";
  }
}

function isoDate(value: unknown): string {
  if (typeof value !== "string") return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toISOString();
}

/** The wall shows these as they are, so anything odd is refused rather than shown. */
export function cleanPlan(raw: unknown): WeekendPlanInput | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const start = isoDate(r.start);
  const end = isoDate(r.end);
  const hours = start && end ? (new Date(end).getTime() - new Date(start).getTime()) / 3_600_000 : 0;
  const kind: WeekendPlanKind = r.kind === "date" ? "date" : "family";
  const plan: WeekendPlanInput = {
    id: typeof r.id === "string" && isClipId(r.id) ? r.id : "",
    kind,
    emoji: text(r.emoji, 8) || (kind === "date" ? "💕" : "🌴"),
    title: text(r.title, 60),
    pitch: text(r.pitch, 220),
    steps: Array.isArray(r.steps) ? r.steps.map((step) => text(step, 90)).filter(Boolean).slice(0, 4) : [],
    start,
    end,
    place: text(r.place, 80),
    address: text(r.address, 140),
    cost: text(r.cost, 60),
    weather: text(r.weather, 80),
    link: httpsUrl(r.link),
    videoSource: httpsUrl(r.videoUrl) || null,
    posterSource: httpsUrl(r.posterUrl) || null
  };
  // An outing runs between half an hour and a long day.
  if (!plan.id || !plan.title || !plan.place || !start || !end || hours < 0.5 || hours > 16) return null;
  return plan;
}

type Row = {
  id: string; kind: WeekendPlanKind; emoji: string; title: string; pitch: string; steps: string; start: string; end: string;
  place: string; address: string; cost: string; weather: string; link: string; video_source: string | null;
  token: string; calendar_event_id: string | null; created_at: string;
};

export function fileFor(id: string, kind: ClipFile) {
  return path.join(WEEKEND_DIR, `${id}.${EXTENSION[kind]}`);
}

export function weekendPageUrl(token: string): string {
  return `${config.trips.publicBase.replace(/\/$/, "")}/weekend/${token}`;
}

function rowToPlan(row: Row): WeekendPlan {
  let steps: string[] = [];
  try {
    const parsed = JSON.parse(row.steps);
    if (Array.isArray(parsed)) steps = parsed.filter((step): step is string => typeof step === "string");
  } catch {
    steps = [];
  }
  return {
    id: row.id, kind: row.kind, emoji: row.emoji, title: row.title, pitch: row.pitch, steps, start: row.start, end: row.end,
    place: row.place, address: row.address, cost: row.cost, weather: row.weather, link: row.link,
    videoUrl: existsSync(fileFor(row.id, "video")) ? `/weekend-media/${row.id}.mp4` : null,
    posterUrl: existsSync(fileFor(row.id, "poster")) ? `/weekend-media/${row.id}.jpg` : null,
    calendarEventId: row.calendar_event_id,
    phoneUrl: weekendPageUrl(row.token),
    createdAt: row.created_at
  };
}

/** Saving the same idea twice updates it, keeping its phone link and calendar entry. */
export async function saveWeekendPlan(plan: WeekendPlanInput, now = new Date()): Promise<WeekendPlan> {
  const db = await getDb();
  await db.run(
    `INSERT INTO weekend_plans (id, kind, emoji, title, pitch, steps, start, end, place, address, cost, weather, link, video_source, token, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET kind = excluded.kind, emoji = excluded.emoji, title = excluded.title, pitch = excluded.pitch,
       steps = excluded.steps, start = excluded.start, end = excluded.end, place = excluded.place, address = excluded.address,
       cost = excluded.cost, weather = excluded.weather, link = excluded.link, video_source = excluded.video_source`,
    plan.id, plan.kind, plan.emoji, plan.title, plan.pitch, JSON.stringify(plan.steps), plan.start, plan.end, plan.place,
    plan.address, plan.cost, plan.weather, plan.link, plan.videoSource, randomBytes(18).toString("base64url"), now.toISOString()
  );
  const old = await db.all<{ id: string }[]>("SELECT id FROM weekend_plans ORDER BY created_at DESC, rowid DESC LIMIT -1 OFFSET ?", KEEP_PLANS);
  for (const { id } of old) {
    await db.run("DELETE FROM weekend_plans WHERE id = ?", id);
    await Promise.all((["video", "poster"] as ClipFile[]).map((kind) => rm(fileFor(id, kind), { force: true })));
  }
  const row = await db.get<Row>("SELECT * FROM weekend_plans WHERE id = ?", plan.id);
  return rowToPlan(row!);
}

/** The newest idea that hasn't finished yet; none once the weekend is over. */
export async function currentWeekendPlan(now = new Date()): Promise<WeekendPlan | null> {
  const db = await getDb();
  const row = await db.get<Row>("SELECT * FROM weekend_plans WHERE end > ? ORDER BY created_at DESC, rowid DESC LIMIT 1", now.toISOString());
  return row ? rowToPlan(row) : null;
}

export async function weekendPlanById(id: string): Promise<WeekendPlan | null> {
  const db = await getDb();
  const row = await db.get<Row>("SELECT * FROM weekend_plans WHERE id = ?", id);
  return row ? rowToPlan(row) : null;
}

export async function weekendPlanByToken(token: string): Promise<WeekendPlan | null> {
  if (!/^[A-Za-z0-9_-]{10,64}$/.test(token)) return null;
  const db = await getDb();
  const row = await db.get<Row>("SELECT * FROM weekend_plans WHERE token = ?", token);
  return row ? rowToPlan(row) : null;
}

/** The wall's own calendar. A second tap finds the first entry rather than adding another. */
export async function addWeekendPlanToCalendar(id: string): Promise<WeekendPlan | null> {
  const plan = await weekendPlanById(id);
  if (!plan) return null;
  if (plan.calendarEventId) return plan;
  const event = await createLocalCalendarEvent({ title: `${plan.emoji} ${plan.title}`, start: plan.start, end: plan.end, location: plan.address || plan.place });
  if (!event) return plan;
  const db = await getDb();
  await db.run("UPDATE weekend_plans SET calendar_event_id = ? WHERE id = ? AND calendar_event_id IS NULL", event.id, id);
  return weekendPlanById(id);
}

export async function saveWeekendFile(id: string, kind: ClipFile, body: Buffer) {
  await mkdir(WEEKEND_DIR, { recursive: true });
  // Written aside and renamed, so the wall never plays half a video.
  const partial = `${fileFor(id, kind)}.part`;
  await writeFile(partial, body);
  await rename(partial, fileFor(id, kind));
}

/** Sent with a download only when it comes from the feed's own host (a clip kept beside the feed). */
function feedHeaders(url: string): Record<string, string> {
  const headers: Record<string, string> = { "User-Agent": "home-scheduler-weekend-planner" };
  if (!config.weekend.feedToken || !config.weekend.feedUrl) return headers;
  try {
    if (new URL(url).host === new URL(config.weekend.feedUrl).host) {
      headers.Authorization = `Bearer ${config.weekend.feedToken}`;
      headers.Accept = "application/vnd.github.raw+json";
    }
  } catch {
    // A bad feed address simply sends no token.
  }
  return headers;
}

/** Copies the routine's clip and cover to the Pi, once. A failed copy just leaves the built-in show. */
export async function fetchWeekendMedia(plan: WeekendPlanInput, fetchImpl?: typeof fetch) {
  const wanted: Array<[ClipFile, string | null, number]> = [["video", plan.videoSource, MAX_VIDEO_BYTES], ["poster", plan.posterSource, MAX_POSTER_BYTES]];
  for (const [kind, source, maxBytes] of wanted) {
    if (!source || existsSync(fileFor(plan.id, kind))) continue;
    try {
      const result = await safeFetch(source, { timeoutMs: 120_000, maxBytes, headers: feedHeaders(source), fetchImpl });
      if (result.status === 200 && looksLike(kind, result.body)) await saveWeekendFile(plan.id, kind, result.body);
      else console.warn(`Weekend ${kind} for ${plan.id} was not a usable file (${result.status}).`);
    } catch (error) {
      console.warn(`Weekend ${kind} for ${plan.id} could not be fetched:`, error instanceof Error ? error.message : error);
    }
  }
}

/** The feed holds one plan, or { "plan": {...} }. */
export function planFromFeed(body: unknown): WeekendPlanInput | null {
  if (body && typeof body === "object" && "plan" in body) return cleanPlan((body as { plan: unknown }).plan);
  return cleanPlan(body);
}

export async function checkWeekendFeed(fetchImpl: typeof fetch = fetch): Promise<WeekendPlan | null> {
  const url = config.weekend.feedUrl;
  if (!url) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30_000);
  try {
    const response = await fetchImpl(url, { headers: feedHeaders(url), signal: controller.signal });
    if (!response.ok) throw new Error(`feed answered ${response.status}`);
    const plan = planFromFeed(await response.json());
    if (!plan) throw new Error("feed holds no usable plan");
    const saved = await saveWeekendPlan(plan);
    await fetchWeekendMedia(plan, fetchImpl);
    return saved;
  } finally {
    clearTimeout(timer);
  }
}

export function startWeekendFeed(minutes = config.weekend.checkMinutes) {
  if (!config.weekend.feedUrl) return;
  const run = () => checkWeekendFeed().catch((error) => console.warn("Weekend feed check failed:", error instanceof Error ? error.message : error));
  void run();
  setInterval(run, Math.max(5, minutes) * 60_000);
}
