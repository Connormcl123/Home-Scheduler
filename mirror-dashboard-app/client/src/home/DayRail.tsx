import { CalendarDays } from "lucide-react";
import type { CalendarEvent } from "@mirror-dashboard/shared";
import { allDay, calendarColor, coming, placeOnRail, railHours, railPercent, timeOf, todays } from "./homeText";

const tint = (color: string, percent: number) => `color-mix(in oklch, ${color} ${percent}%, transparent)`;
/** Share of the rail a title and its time need to stay readable. */
const MIN_WIDTH = 17;

function Dot({ event }: { event: CalendarEvent }) {
  return <span className="h-3 w-3 shrink-0 rounded-full" style={{ background: calendarColor(event) }} />;
}

/** Today on an hour scale, with the sun (or moon) riding the now line, and what comes next beside it. */
export function DayRail({ events, ready, now, onOpen }: { events: CalendarEvent[]; ready: boolean; now: Date; onOpen: () => void }) {
  const today = todays(events, now);
  const timed = today.filter((event) => !allDay(event));
  const whole = today.filter(allDay);
  const hours = railHours(timed, now);
  const { spots, lanes } = placeOnRail(timed, now, hours, MIN_WIDTH);
  const next = coming(events, now, 4);
  const quiet = !ready ? "Loading the calendar…" : timed.length ? "" : whole.length ? "Nothing timed today" : "Nothing on the calendar today";

  return (
    <button type="button" onClick={onOpen} aria-label="Open the calendar"
      className="flex h-[236px] w-full gap-8 rounded-[30px] border border-amb-border bg-amb-card py-5 pl-8 pr-7 text-left shadow-ambient active:scale-[0.995]">
      <span className="flex min-w-0 flex-1 flex-col gap-2">
        <span className="flex items-baseline justify-between gap-6">
          <Label>Today</Label>
          {whole.length > 0 && <span className="truncate text-xl font-semibold text-amb-ink">All day: {whole.map((event) => event.title.trim()).join(", ")}</span>}
        </span>
        {/* Two rows is the most that stays readable; a busier day is a plain list. */}
        {lanes > 2 ? <DayList events={timed} now={now} /> : (
          <Rail now={now} hours={hours} quiet={quiet}>
            {timed.map((event, index) => {
              const { left, width, lane } = spots[index];
              const color = calendarColor(event);
              const past = new Date(event.end ?? event.start) < now;
              return (
                <span key={event.id} className="absolute flex min-w-0 flex-col justify-center overflow-hidden rounded-xl px-3"
                  style={{ left: `${left}%`, width: `calc(${width}% - 4px)`, top: lanes > 1 ? `${lane * 51}%` : 0, height: lanes > 1 ? "49%" : "100%", background: tint(color, past ? 10 : 24) }}>
                  <span className={`text-xl font-semibold leading-6 ${past ? "text-amb-muted" : "text-amb-ink"} ${lanes > 1 ? "truncate" : "line-clamp-2"}`}>{event.title.trim()}</span>
                  <span className="flex items-center gap-2 text-xl leading-6 text-amb-ink"><Dot event={event} />{timeOf(new Date(event.start))}</span>
                </span>
              );
            })}
          </Rail>
        )}
      </span>

      <span className="flex w-[560px] shrink-0 flex-col gap-2 border-l border-amb-border pl-7">
        <Label>Coming up</Label>
        {ready && !next.length && <span className="text-xl text-amb-muted">Nothing in the next two weeks.</span>}
        {next.map((event) => {
          const from = new Date(event.start);
          return (
            <span key={event.id} className="flex min-w-0 items-center gap-3 leading-8">
              <span className="w-[126px] shrink-0 whitespace-nowrap text-2xl font-semibold text-amb-ink">{from.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })}</span>
              <Dot event={event} />
              <span className="min-w-0 flex-1 truncate text-2xl text-amb-ink">{event.title.trim()}</span>
              <span className="shrink-0 text-2xl text-amb-muted">{allDay(event) ? "All day" : timeOf(from)}</span>
            </span>
          );
        })}
      </span>
    </button>
  );
}

function Label({ children }: { children: string }) {
  return <span className="flex shrink-0 items-center gap-2.5 text-xl font-semibold text-amb-muted"><CalendarDays className="h-5 w-5" />{children}</span>;
}

function Rail({ now, hours, quiet, children }: { now: Date; hours: { start: number; end: number }; quiet: string; children: React.ReactNode }) {
  const { start, end } = hours;
  const nowAt = railPercent(now, now, hours);
  const night = now.getHours() >= 19 || now.getHours() < 6;
  const marks = Array.from({ length: end - start + 1 }, (_, index) => start + index);
  const place = (hour: number) => `${((hour - start) / (end - start)) * 100}%`;
  return (
    <span className="relative block min-h-0 flex-1">
      {/* The part of the day already gone is washed out. */}
      <span className="absolute inset-y-0 left-0 rounded-l-2xl" style={{ width: `${nowAt}%`, background: tint("var(--amb-ink)", 6) }} />
      {marks.map((hour) => <span key={hour} className="absolute inset-y-0 w-px bg-amb-border" style={{ left: place(hour) }} />)}
      <span className="absolute inset-x-0 top-2 bottom-9 block">
        {children}
        {quiet && <span className="absolute inset-0 flex items-center justify-center font-display text-[30px] italic text-amb-muted">{quiet}</span>}
      </span>
      {marks.filter((hour) => hour % 3 === 0 && hour < end).map((hour) => (
        <span key={hour} className="absolute bottom-0 -translate-x-1/2 text-xl leading-7 text-amb-muted" style={{ left: place(hour) }}>{hour % 12 || 12} {hour < 12 ? "am" : "pm"}</span>
      ))}
      <span className="absolute top-0 bottom-8 w-0.5 -translate-x-1/2 bg-amb-accent" style={{ left: `${nowAt}%` }}>
        <span className="absolute -top-3 left-1/2 h-6 w-6 -translate-x-1/2 rounded-full border-2 border-amb-accent" style={{ background: night ? "oklch(0.93 0.02 250)" : "oklch(0.93 0.13 85)" }} />
      </span>
    </span>
  );
}

const LIST_ROWS = 8;

function DayList({ events, now }: { events: CalendarEvent[]; now: Date }) {
  // What is still ahead comes first when there is not room for all of it.
  const ahead = events.filter((event) => new Date(event.end ?? event.start) >= now);
  const shown = (events.length > LIST_ROWS ? ahead : events).slice(0, LIST_ROWS);
  const more = events.length > LIST_ROWS ? ahead.length - shown.length : 0;
  return (
    <span className="grid min-h-0 flex-1 grid-flow-col grid-cols-2 grid-rows-4 gap-x-8">
      {shown.map((event, index) => {
        const past = new Date(event.end ?? event.start) < now;
        return (
          <span key={event.id} className="flex min-w-0 items-center gap-3 text-2xl">
            <span className="w-[108px] shrink-0 text-right text-amb-muted">{timeOf(new Date(event.start))}</span>
            <Dot event={event} />
            <span className={`truncate ${past ? "text-amb-muted" : "font-semibold text-amb-ink"}`}>{event.title.trim()}{more > 0 && index === shown.length - 1 ? ` and ${more} more` : ""}</span>
          </span>
        );
      })}
    </span>
  );
}
