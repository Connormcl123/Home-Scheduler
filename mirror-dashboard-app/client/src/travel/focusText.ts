import type { TripFocus } from "@mirror-dashboard/shared";

export const dollars = (value: number) => `$${Math.round(value).toLocaleString("en-US")}`;

const day = (date: string) => new Date(`${date}T12:00:00`);

/** "Fri, Mar 12 to Fri, Mar 19" */
export function focusDates(trip: Pick<TripFocus, "startDate" | "endDate">): string {
  const shown = { weekday: "short", month: "short", day: "numeric" } as const;
  return `${day(trip.startDate).toLocaleDateString("en-US", shown)} to ${day(trip.endDate).toLocaleDateString("en-US", shown)}`;
}

/** "2 adults and 1 child" */
export function focusParty({ adults, children }: TripFocus["travelers"]): string {
  const grown = `${adults} adult${adults === 1 ? "" : "s"}`;
  return children ? `${grown} and ${children} ${children === 1 ? "child" : "children"}` : grown;
}

/** When the prices are from, or what is happening instead. */
export function focusStatus(trip: TripFocus, now: Date): string {
  if (trip.datesPassed) return "These dates have passed. Pick new ones to keep looking.";
  if (trip.error) return "The last look didn't finish. The PC tries again within the hour.";
  if (trip.waiting) return trip.checkedAt ? "Looking again. New results take about 15 minutes." : "Looking now. The first results take about 15 minutes.";
  if (!trip.checkedAt) return "";
  const at = new Date(trip.checkedAt);
  const time = at.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }).replace(/\s+/g, " ").toLowerCase();
  const today = at.toDateString() === now.toDateString();
  return `Checked ${today ? "today" : at.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })} at ${time}`;
}

/** "Down $40 from $764 on Jan 2", against the last different lowest fare for the same trip. */
export function fareChange(trip: Pick<TripFocus, "flights" | "previousFare">): string | null {
  if (!trip.previousFare || !trip.flights.length) return null;
  const low = Math.min(...trip.flights.map((flight) => flight.pricePerPerson));
  const gap = Math.round(low - trip.previousFare.price);
  if (!gap) return null;
  const when = new Date(trip.previousFare.at).toLocaleDateString("en-US", { month: "short", day: "numeric" });
  return `${gap < 0 ? "Down" : "Up"} ${dollars(Math.abs(gap))} from ${dollars(trip.previousFare.price)} on ${when}`;
}
