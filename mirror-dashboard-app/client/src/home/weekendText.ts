import type { WeekendPlan } from "@mirror-dashboard/shared";

/** Monday, Wednesday and Friday: the days the weekend idea plays by itself. */
export const SHOW_DAYS = [1, 3, 5];
/** It plays on its own only between these hours, never in the middle of the night. */
export const SHOW_FROM_HOUR = 7;
export const SHOW_UNTIL_HOUR = 20;

const localKey = (date: Date) => date.toLocaleDateString("en-CA");

/** One play per idea per show day: the key the wall remembers once it has played. */
export function showKey(plan: Pick<WeekendPlan, "id">, now: Date): string {
  return `${plan.id}|${localKey(now)}`;
}

/** True when today is a show day, the hour suits, the idea is still ahead and it hasn't played today. */
export function showDue(plan: Pick<WeekendPlan, "id" | "start">, now: Date, lastShown: string | null): boolean {
  if (!SHOW_DAYS.includes(now.getDay())) return false;
  const hour = now.getHours();
  if (hour < SHOW_FROM_HOUR || hour >= SHOW_UNTIL_HOUR) return false;
  if (new Date(plan.start).getTime() <= now.getTime()) return false;
  return lastShown !== showKey(plan, now);
}

/** "9 AM" or "12:30 PM". */
export function clockText(date: Date): string {
  const hours = date.getHours();
  const minutes = date.getMinutes();
  const suffix = hours < 12 ? "AM" : "PM";
  const hour = hours % 12 || 12;
  return minutes ? `${hour}:${String(minutes).padStart(2, "0")} ${suffix}` : `${hour} ${suffix}`;
}

function daysBetween(from: Date, to: Date): number {
  const a = new Date(from.getFullYear(), from.getMonth(), from.getDate()).getTime();
  const b = new Date(to.getFullYear(), to.getMonth(), to.getDate()).getTime();
  return Math.round((b - a) / 86_400_000);
}

/** The day, said the way people say it: today, tomorrow, this Saturday, or the date further out. */
export function dayText(start: Date, now: Date): string {
  const days = daysBetween(now, start);
  if (days === 0) return "Today";
  if (days === 1) return "Tomorrow";
  const weekday = start.toLocaleDateString("en-US", { weekday: "long" });
  if (days > 1 && days < 7) return `This ${weekday}`;
  return start.toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric" });
}

/** "This Saturday, 9 AM to 12:30 PM". */
export function whenLabel(plan: Pick<WeekendPlan, "start" | "end">, now: Date): string {
  const start = new Date(plan.start);
  return `${dayText(start, now)}, ${clockText(start)} to ${clockText(new Date(plan.end))}`;
}

/** The opening line of the show, chosen by the day it plays. */
export function greetingLine(now: Date): string {
  switch (now.getDay()) {
    case 1: return "Happy Monday!";
    case 3: return "Halfway to the weekend!";
    case 5: return "It's Friday!";
    case 0:
    case 6: return "Happy weekend!";
    default: return "Something to look forward to";
  }
}

/** The line under the greeting: how far off the idea is. */
export function teaserLine(plan: Pick<WeekendPlan, "start" | "kind">, now: Date): string {
  const days = daysBetween(now, new Date(plan.start));
  const what = plan.kind === "date" ? "a date idea for the two of you" : "a fun idea for the family";
  if (days <= 0) return `Here's ${what} for today`;
  if (days === 1) return `Here's ${what} for tomorrow`;
  return `Here's ${what}, ${days} days away`;
}

/** Little things that float across the opening slide. */
export function confettiFor(plan: Pick<WeekendPlan, "kind" | "emoji">): string[] {
  const base = plan.kind === "date" ? ["💕", "✨", "🌙", "🥂"] : ["☀️", "🎈", "🌴", "🐚"];
  return [plan.emoji, ...base];
}
