import type { SuggestionStatus, TikTokSuggestion } from "@mirror-dashboard/shared";
import { getDb } from "../db.js";
import { isClipId } from "./clips.js";

/** What the clipper sends for each idea; the Pi adds the state. */
export type SuggestionIdea = Omit<TikTokSuggestion, "status" | "updatedAt">;

const STATUSES: SuggestionStatus[] = ["open", "picked", "clipping", "sent", "failed"];
/** A picked idea is mid-job on the PC: a new round must not drop it. */
const IN_FLIGHT = ["picked", "clipping"];
/** Three new ideas plus any still being clipped. */
const LIST_LIMIT = 6;

function text(value: unknown, max: number): string {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : "";
}

function httpsUrl(value: unknown): string {
  if (typeof value !== "string" || value.length > 500) return "";
  try {
    return new URL(value).protocol === "https:" ? value : "";
  } catch {
    return "";
  }
}

/** The wall shows these as they are, so anything odd is refused rather than shown. */
export function cleanIdea(raw: unknown): SuggestionIdea | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const idea = {
    id: typeof r.id === "string" && isClipId(r.id) ? r.id : "",
    headline: text(r.headline, 60),
    why: text(r.why, 90),
    videoTitle: text(r.videoTitle, 120),
    channel: text(r.channel, 60),
    videoUrl: httpsUrl(r.videoUrl),
    thumbnailUrl: httpsUrl(r.thumbnailUrl)
  };
  return idea.id && idea.headline && idea.videoUrl && idea.thumbnailUrl ? idea : null;
}

export function isSuggestionStatus(value: unknown): value is SuggestionStatus {
  return typeof value === "string" && (STATUSES as string[]).includes(value);
}

type Row = {
  id: string; headline: string; why: string; video_title: string; channel: string;
  video_url: string; thumbnail_url: string; status: SuggestionStatus; updated_at: string;
};

export async function listSuggestions(): Promise<TikTokSuggestion[]> {
  const db = await getDb();
  const rows = await db.all<Row[]>("SELECT * FROM tiktok_suggestions ORDER BY CASE WHEN status = 'open' THEN 1 ELSE 0 END, created_at DESC, rowid ASC LIMIT ?", LIST_LIMIT);
  return rows.map((row) => ({
    id: row.id, headline: row.headline, why: row.why, videoTitle: row.video_title, channel: row.channel,
    videoUrl: row.video_url, thumbnailUrl: row.thumbnail_url, status: row.status, updatedAt: row.updated_at
  }));
}

/** A new round: the old open, sent and failed ideas go; one being clipped stays. */
export async function replaceSuggestions(ideas: SuggestionIdea[]) {
  const db = await getDb();
  const now = new Date().toISOString();
  await db.exec("BEGIN");
  try {
    await db.run(`DELETE FROM tiktok_suggestions WHERE status NOT IN (${IN_FLIGHT.map(() => "?").join(", ")})`, ...IN_FLIGHT);
    for (const idea of ideas) {
      await db.run(
        `INSERT INTO tiktok_suggestions (id, headline, why, video_title, channel, video_url, thumbnail_url, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'open', ?, ?) ON CONFLICT(id) DO NOTHING`,
        idea.id, idea.headline, idea.why, idea.videoTitle, idea.channel, idea.videoUrl, idea.thumbnailUrl, now, now
      );
    }
    await db.exec("COMMIT");
  } catch (error) {
    await db.exec("ROLLBACK");
    throw error;
  }
}

/** A tap on the wall. Only an open idea can be picked, so a second tap does nothing. */
export async function pickSuggestion(id: string): Promise<boolean> {
  const db = await getDb();
  const result = await db.run("UPDATE tiktok_suggestions SET status = 'picked', updated_at = ? WHERE id = ? AND status = 'open'", new Date().toISOString(), id);
  return (result.changes ?? 0) > 0;
}

/** The clipper's progress on a picked idea. */
export async function setSuggestionStatus(id: string, status: unknown): Promise<boolean> {
  if (!isSuggestionStatus(status)) return false;
  const db = await getDb();
  const result = await db.run("UPDATE tiktok_suggestions SET status = ?, updated_at = ? WHERE id = ?", status, new Date().toISOString(), id);
  return (result.changes ?? 0) > 0;
}
