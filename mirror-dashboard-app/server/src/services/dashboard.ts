import type { CalendarEvent, DashboardSummary } from "@mirror-dashboard/shared";
import { getCalendarEvents } from "./calendar.js";
import { getFinanceSummary } from "./finance/index.js";
import { getNews } from "./news.js";
import { getTodayNote } from "./notes.js";
import { listTasks } from "./tasks.js";
import { getWeather } from "./weather.js";
import { addDays, todayIso } from "../utils/dates.js";

/** What Home draws: anything not over before today, up to two weeks out. */
export function homeEvents(events: CalendarEvent[], now: Date): CalendarEvent[] {
  const from = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const to = addDays(from, 15);
  return events.filter((event) => new Date(event.start) < to && (new Date(event.start) >= from || new Date(event.end ?? event.start) > from));
}

export async function getDashboard(): Promise<DashboardSummary> {
  const [calendar, tasks, todayNote, weather, news, finance] = await Promise.all([
    getCalendarEvents(),
    listTasks({ today: todayIso() }),
    getTodayNote(),
    getWeather(),
    getNews(),
    getFinanceSummary()
  ]);

  return {
    generatedAt: new Date().toISOString(),
    calendar: homeEvents(calendar, new Date()),
    // Every open one: Home fills its column and scrolls for the rest.
    tasks: tasks.filter((task) => !task.completed),
    todayNote,
    weather,
    news,
    finance
  };
}
