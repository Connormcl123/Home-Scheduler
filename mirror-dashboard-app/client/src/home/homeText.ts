import type { CalendarEvent, SuggestionStatus, WeatherSummary } from "@mirror-dashboard/shared";
import { dateKey } from "../packages/packageText";

const HOUR = 3_600_000;

function endOf(event: CalendarEvent): Date {
  const start = new Date(event.start);
  return event.end ? new Date(event.end) : new Date(start.getTime() + HOUR);
}

/** Feeds mark all-day events as midnight to midnight; anything 20 hours or longer counts. */
export function allDay(event: CalendarEvent): boolean {
  return endOf(event).getTime() - new Date(event.start).getTime() >= 20 * HOUR;
}

const midnight = (date: Date, days = 0) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);

/** Everything touching today, so day two of a trip counts too. An event ending at midnight belongs to the day before. */
export function todays(events: CalendarEvent[], now: Date): CalendarEvent[] {
  const from = midnight(now);
  const to = midnight(now, 1);
  return events
    .filter((event) => {
      const start = new Date(event.start);
      return start < to && (start >= from || endOf(event) > from);
    })
    .sort((a, b) => a.start.localeCompare(b.start));
}

/** The rail runs 7 am to 10 pm, stretched to fit anything earlier or later today. */
export function railHours(timed: CalendarEvent[], now: Date): { start: number; end: number } {
  const from = midnight(now);
  const to = midnight(now, 1);
  let start = 7;
  let end = 22;
  for (const event of timed) {
    const begins = new Date(event.start);
    const finish = endOf(event);
    if (begins >= from) start = Math.min(start, begins.getHours());
    // An event running past midnight ends the rail at midnight.
    end = Math.max(end, finish >= to ? 24 : finish.getHours() + (finish.getMinutes() ? 1 : 0));
  }
  return { start, end };
}

/** Where a moment sits along the rail, 0 to 100; anything before or after today is held at the ends. */
export function railPercent(date: Date, now: Date, hours: { start: number; end: number }): number {
  const minutes = date < midnight(now) ? 0 : date >= midnight(now, 1) ? 1440 : date.getHours() * 60 + date.getMinutes();
  return Math.min(100, Math.max(0, ((minutes - hours.start * 60) / ((hours.end - hours.start) * 60)) * 100));
}

export type RailSpot = { left: number; width: number; lane: number };

/**
 * Where each event is drawn. Lanes come from the drawn widths, not the times:
 * a short event is widened to stay readable, and must not cover its neighbour.
 */
export function placeOnRail(timed: CalendarEvent[], now: Date, hours: { start: number; end: number }, minWidth: number): { spots: RailSpot[]; lanes: number } {
  const laneEnds: number[] = [];
  const spots = timed.map((event) => {
    const from = railPercent(new Date(event.start), now, hours);
    const width = Math.max(railPercent(endOf(event), now, hours) - from, minWidth);
    const left = Math.min(from, 100 - width);
    let lane = laneEnds.findIndex((end) => left >= end);
    if (lane < 0) lane = laneEnds.length;
    laneEnds[lane] = left + width;
    return { left, width, lane };
  });
  return { spots, lanes: laneEnds.length };
}

const CALENDAR_COLORS = ["#3b82f6", "#ec4899", "#10b981", "#f59e0b", "#8b5cf6", "#14b8a6"];

/** One colour per calendar, from the feed number its ids start with; events made here use the accent. */
export function calendarColor(event: Pick<CalendarEvent, "id">): string {
  const feed = /^(\d+)-/.exec(event.id);
  return feed ? CALENDAR_COLORS[Number(feed[1]) % CALENDAR_COLORS.length] : "var(--amb-accent)";
}

/** The next few events after today, within two weeks. */
export function coming(events: CalendarEvent[], now: Date, limit: number): CalendarEvent[] {
  const today = dateKey(now);
  const horizon = now.getTime() + 14 * 24 * HOUR;
  return events
    .filter((event) => dateKey(new Date(event.start)) > today && new Date(event.start).getTime() <= horizon)
    .sort((a, b) => a.start.localeCompare(b.start))
    .slice(0, limit);
}

/** The sky and what it feels like now, then the day ahead, then how old the reading is when it is not fresh. */
export function weatherLines(weather: WeatherSummary, now: Date): string[] {
  const { current } = weather;
  const today = weather.daily.find((day) => day.date === dateKey(now));
  const feels = Math.abs(current.apparentTemperature - current.temperature) >= 3 ? `, feels like ${current.apparentTemperature}°` : "";
  const lines = [`${current.description}${feels}`];
  if (today) {
    const later = today.description !== current.description && now.getHours() < 18 ? `, ${today.description.toLowerCase()} later` : "";
    lines.push(`High ${today.high}°, low ${today.low}°${later}`);
  }
  if (weather.asOf && now.getTime() - new Date(weather.asOf).getTime() > 30 * 60_000) {
    const read = new Date(weather.asOf);
    lines.push(`As of ${dateKey(read) === dateKey(now) ? "" : `${read.toLocaleDateString("en-US", { weekday: "long" })}, `}${timeOf(read)}`);
  }
  return lines;
}

/** "$1,773 left of $2,360, on track for the month", or "$464 over the $2,360 budget". */
export function budgetLine(spent: number, limit: number, now: Date): { text: string; over: boolean } {
  if (spent > limit) return { text: `${dollars(spent - limit)} over the ${dollars(limit)} budget`, over: true };
  return { text: `${dollars(limit - spent)} left of ${dollars(limit)}, ${moneyPace(spent, limit, now).over ? "spending faster than the month allows" : "on track for the month"}`, over: false };
}

export function dollars(value: number): string {
  return value.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
}

/** "8:45 AM" to "8:45 am", so written lines match the clock times beside them. */
export function quietTimes(text: string): string {
  return text.replace(/(\d)\s*(AM|PM)\b/g, (_, digit: string, half: string) => `${digit} ${half.toLowerCase()}`);
}

const DEAL_DAYS = 3;

/** Trip ideas from the last few days; older ones have stale prices, so Home leaves them to the Travel tab. */
export function freshDeals<T extends { generatedFor: string }>(deals: T[], now: Date): T[] {
  const oldest = dateKey(midnight(now, -DEAL_DAYS));
  return deals.filter((deal) => deal.generatedFor >= oldest);
}

/** "9:45 am" */
export function timeOf(date: Date): string {
  return date.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }).replace(/\s+/g, " ").toLowerCase();
}

/** "Due today", "Due tomorrow", "Due Friday", "Due Sep 30", or "Overdue since Sep 9". */
export function dueLabel(dueDate: string | null | undefined, now: Date): { text: string; late: boolean } | null {
  if (!dueDate) return null;
  const today = dateKey(now);
  const day = new Date(`${dueDate}T12:00:00`);
  const monthDay = day.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  if (dueDate < today) return { text: `Overdue since ${monthDay}`, late: true };
  if (dueDate === today) return { text: "Due today", late: false };
  const days = Math.round((day.getTime() - new Date(`${today}T12:00:00`).getTime()) / (24 * HOUR));
  if (days === 1) return { text: "Due tomorrow", late: false };
  if (days <= 6) return { text: `Due ${day.toLocaleDateString("en-US", { weekday: "long" })}`, late: false };
  return { text: `Due ${monthDay}`, late: false };
}

/** "just now", "12 min ago", "3 hours ago", "yesterday", "Tuesday", then "Nov 14". */
export function postedAgo(iso: string, now: Date): string {
  const when = new Date(iso);
  const minutes = Math.max(0, Math.round((now.getTime() - when.getTime()) / 60_000));
  if (minutes < 2) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  if (dateKey(when) === dateKey(now)) return `${Math.round(minutes / 60)} hour${minutes < 90 ? "" : "s"} ago`;
  const days = Math.round((new Date(`${dateKey(now)}T12:00:00`).getTime() - new Date(`${dateKey(when)}T12:00:00`).getTime()) / (24 * HOUR));
  if (days === 1) return "yesterday";
  if (days < 7) return when.toLocaleDateString("en-US", { weekday: "long" });
  return when.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

/** The caption without its hashtags, which are for TikTok rather than the kitchen. */
export function captionText(caption: string): string {
  return caption.replace(/(^|\s)#\S+/g, " ").replace(/\s+/g, " ").trim() || caption.trim();
}

/** Where spending sits in the budget, and where an even pace would have it by today. */
export function moneyPace(spent: number, limit: number, now: Date): { spentPercent: number; expectedPercent: number; over: boolean } {
  const days = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const expected = (now.getDate() / days) * limit;
  return {
    spentPercent: limit > 0 ? Math.min(100, (spent / limit) * 100) : 0,
    expectedPercent: Math.min(100, (now.getDate() / days) * 100),
    over: spent > expected
  };
}

const SUGGESTION_STATE: Record<SuggestionStatus, string> = {
  open: "Tap to preview",
  picked: "Clipping…",
  clipping: "Clipping…",
  sent: "Sent to Telegram",
  failed: "Couldn't clip this one"
};

/** The line under a suggested post: what a tap does, or what happened after asking for clips. */
export function suggestionState(status: SuggestionStatus): string {
  return SUGGESTION_STATE[status];
}
