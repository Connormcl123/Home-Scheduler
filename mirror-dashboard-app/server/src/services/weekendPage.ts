import type { WeekendPlan } from "@mirror-dashboard/shared";
import { config } from "../config.js";

/**
 * What a phone opens after scanning the weekend idea on the wall: the plan,
 * and one tap to put it in the phone's calendar (an .ics file for iPhone, a
 * prefilled event for Google Calendar).
 */

const escapeHtml = (value: string) =>
  value.replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character] as string);

/** 2027-01-02T14:00:00.000Z becomes 20270102T140000Z, the form both calendars take. */
export function calendarStamp(iso: string): string {
  return new Date(iso).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
}

/** "Saturday, Jan 2, 9:00 AM to 12:30 PM" in the house's time zone. */
export function whenText(plan: Pick<WeekendPlan, "start" | "end">, timeZone = config.weather.timezone): string {
  const start = new Date(plan.start);
  const end = new Date(plan.end);
  const day = start.toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric", timeZone });
  // Newer ICU puts a narrow no-break space before AM and PM; a plain space reads the same everywhere.
  const time = (date: Date) => date.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone }).replace(/\u202f/g, " ");
  return `${day}, ${time(start)} to ${time(end)}`;
}

function details(plan: WeekendPlan): string {
  return [plan.pitch, ...plan.steps.map((step, index) => `${index + 1}. ${step}`), plan.cost && `Cost: ${plan.cost}`, plan.link].filter(Boolean).join("\n");
}

/** RFC 5545 text: backslashes, commas, semicolons and line breaks are escaped. */
function icsText(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/,/g, "\\,").replace(/;/g, "\\;");
}

/** Lines longer than 75 bytes are folded onto continuation lines that start with a space. */
function fold(line: string): string {
  const parts: string[] = [];
  let current = "";
  for (const character of line) {
    if (Buffer.byteLength(current + character) > (parts.length ? 74 : 75)) {
      parts.push(current);
      current = "";
    }
    current += character;
  }
  parts.push(current);
  return parts.join("\r\n ");
}

export function weekendIcs(plan: WeekendPlan, now = new Date()): string {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Home Scheduler//Weekend planner//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:weekend-${plan.id}@home-scheduler`,
    `DTSTAMP:${calendarStamp(now.toISOString())}`,
    `DTSTART:${calendarStamp(plan.start)}`,
    `DTEND:${calendarStamp(plan.end)}`,
    `SUMMARY:${icsText(`${plan.emoji} ${plan.title}`)}`,
    `LOCATION:${icsText(plan.address || plan.place)}`,
    `DESCRIPTION:${icsText(details(plan))}`,
    ...(plan.link ? [`URL:${plan.link}`] : []),
    // A nudge the evening before, in case it was added days ahead.
    "BEGIN:VALARM",
    "ACTION:DISPLAY",
    `DESCRIPTION:${icsText(plan.title)}`,
    "TRIGGER:-PT12H",
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR"
  ];
  return `${lines.map(fold).join("\r\n")}\r\n`;
}

export function googleCalendarUrl(plan: WeekendPlan): string {
  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: `${plan.emoji} ${plan.title}`,
    dates: `${calendarStamp(plan.start)}/${calendarStamp(plan.end)}`,
    details: details(plan),
    location: plan.address || plan.place
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

export function mapsUrl(plan: WeekendPlan): string {
  return `https://maps.apple.com/?q=${encodeURIComponent(plan.address || plan.place)}`;
}

export function weekendPage(plan: WeekendPlan, token: string): string {
  const button = (href: string, label: string, primary = false) =>
    `<a class="btn${primary ? " primary" : ""}" href="${escapeHtml(href)}"${href.startsWith("https://") ? ' target="_blank" rel="noopener"' : ""}>${escapeHtml(label)}</a>`;
  const steps = plan.steps.map((step) => `<li>${escapeHtml(step)}</li>`).join("");
  const chips = [plan.cost, plan.weather].filter(Boolean).map((chip) => `<span class="chip">${escapeHtml(chip)}</span>`).join("");

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(plan.title)}</title>
<style>
  :root { color-scheme: light dark; --ink: #2b1d14; --muted: #7a6152; --card: #fffaf4; --bg: #ffe9d6; --line: #f1d3bb; --accent: #e2583e; }
  @media (prefers-color-scheme: dark) {
    :root { --ink: #fbeee4; --muted: #c9ab98; --card: #2a1d17; --bg: #1a1210; --line: #46322a; --accent: #ff8a6b; }
  }
  * { box-sizing: border-box; }
  body { margin: 0; padding: 22px 16px 48px; background: var(--bg); color: var(--ink); font: 17px/1.45 -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }
  .emoji { font-size: 56px; line-height: 1; }
  h1 { margin: 8px 0 4px; font-size: 30px; line-height: 1.1; }
  .when { color: var(--muted); font-weight: 600; margin: 0; }
  .place { margin: 2px 0 0; color: var(--muted); }
  .card { margin: 18px 0; padding: 16px; background: var(--card); border: 1px solid var(--line); border-radius: 18px; }
  .card p { margin: 0 0 10px; }
  ol { margin: 0; padding-left: 22px; }
  li { margin: 4px 0; }
  .chips { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 12px; }
  .chip { padding: 4px 12px; border-radius: 999px; background: var(--bg); font-weight: 600; font-size: 15px; }
  .btn { display: block; margin: 10px 0; padding: 15px 18px; border-radius: 14px; border: 1px solid var(--line); background: var(--card); color: var(--ink); font-weight: 700; text-align: center; text-decoration: none; }
  .btn.primary { background: var(--accent); border-color: var(--accent); color: #fff; }
</style>
</head>
<body>
  <div class="emoji">${escapeHtml(plan.emoji)}</div>
  <h1>${escapeHtml(plan.title)}</h1>
  <p class="when">${escapeHtml(whenText(plan))}</p>
  <p class="place">${escapeHtml(plan.place)}${plan.address ? `, ${escapeHtml(plan.address)}` : ""}</p>
  <div class="card">
    ${plan.pitch ? `<p>${escapeHtml(plan.pitch)}</p>` : ""}
    ${steps ? `<ol>${steps}</ol>` : ""}
    ${chips ? `<div class="chips">${chips}</div>` : ""}
  </div>
  ${button(`/weekend/${token}/event.ics`, "Add to iPhone calendar", true)}
  ${button(googleCalendarUrl(plan), "Add to Google Calendar")}
  ${button(mapsUrl(plan), "Directions")}
  ${plan.link ? button(plan.link, "Open the place's page") : ""}
</body>
</html>`;
}
