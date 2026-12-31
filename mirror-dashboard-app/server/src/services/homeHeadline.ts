import type { CalendarEvent, PackageView, Task } from "@mirror-dashboard/shared";
import { todayIso } from "../utils/dates.js";

const HOUR = 3_600_000;
const time = (date: Date) => date.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }).replace(/\s+/g, " ").toLowerCase();
const allDay = (event: CalendarEvent) => Boolean(event.end) && new Date(event.end!).getTime() - new Date(event.start).getTime() >= 20 * HOUR;

/**
 * Home's one line when the model is not writing it: the most useful thing about
 * today. Empty when there is nothing the rest of the screen does not already say.
 */
export function localHeadline(input: {
  now: Date;
  events: CalendarEvent[];
  tasks: Pick<Task, "title" | "dueDate" | "completed">[];
  packages: Pick<PackageView, "item" | "status" | "arrivalStart" | "arrivalEnd">[];
  dinner?: string | null;
}): string {
  const { now } = input;
  const today = todayIso(now);
  const next = input.events
    .filter((event) => !allDay(event) && new Date(event.start) > now && todayIso(new Date(event.start)) === today)
    .sort((a, b) => a.start.localeCompare(b.start))[0];
  const startsIn = next ? new Date(next.start).getTime() - now.getTime() : Infinity;
  if (next && startsIn <= 2 * HOUR) return `${next.title.trim()} starts at ${time(new Date(next.start))}.`;

  // On the van, or on the last day of its window: a window that only opens today may still run for days.
  const arriving = input.packages.filter((pkg) => {
    const last = pkg.arrivalEnd ?? pkg.arrivalStart;
    return pkg.status !== "delivered" && (last === today || (pkg.status === "out_for_delivery" && (!last || last > today)));
  });
  const overdue = input.tasks.filter((task) => !task.completed && task.dueDate && task.dueDate < today);
  const parts: string[] = [];
  if (arriving.length) parts.push(arriving.length === 1 ? `${arriving[0].item} should arrive today` : `${arriving.length} packages should arrive today`);
  if (overdue.length) parts.push(overdue.length === 1 ? `${overdue[0].title.trim()} is overdue` : `${overdue.length} tasks are overdue`);
  if (parts.length) return `${parts.join(", and ")}.`;

  if (next) return `Later today: ${next.title.trim()} at ${time(new Date(next.start))}.`;
  const due = input.tasks.filter((task) => !task.completed && task.dueDate === today);
  if (due.length) return due.length === 1 ? `Due today: ${due[0].title.trim()}.` : `${due.length} tasks are due today.`;
  if (input.dinner && now.getHours() >= 15 && now.getHours() < 20) return `Dinner tonight is ${input.dinner.trim()}.`;
  return "";
}
