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

/** Whole days until the trip starts. */
export function daysToGo(startDate: string, now: Date): number {
  return Math.round((day(startDate).getTime() - new Date(now).setHours(12, 0, 0, 0)) / 86_400_000);
}

/** "2 stops in Philadelphia, Miami" becomes the cities to mark along the route. */
export function stopCities(stops: string): string[] {
  const cities = /stops? in (.+)$/.exec(stops)?.[1];
  return cities ? cities.split(", ") : [];
}

/** Whether this is the lowest fare of several. Not "fastest": some airlines never appear on Expedia. */
export function isCheapest(flight: TripFocus["flights"][number], all: TripFocus["flights"]): boolean {
  return all.length > 1 && all.every((other) => flight.pricePerPerson <= other.pricePerPerson);
}

/** A different one of the trip's photos each day, so the top of the page stays fresh. */
export function photoOfTheDay(trip: TripFocus, now: Date): string | null {
  const photos = trip.ideas.flatMap((idea) => idea.imageUrl ? [idea.imageUrl] : []);
  return photos.length ? photos[Math.abs(daysToGo(trip.startDate, now)) % photos.length] : null;
}

/** The cheapest stay in each town, so the page compares towns and the list behind it compares hotels. */
export function cheapestByTown(stays: TripFocus["stays"]): TripFocus["stays"] {
  const best = new Map<string, TripFocus["stays"][number]>();
  for (const stay of stays) {
    const current = best.get(stay.place);
    if (!current || stay.nightlyPrice < current.nightlyPrice) best.set(stay.place, stay);
  }
  return [...best.values()].sort((a, b) => a.nightlyPrice - b.nightlyPrice);
}

/** The State Department's 1 to 4, when this fact is the advisory. */
export function advisoryLevel(title: string): number | null {
  return Number(/\blevel ([1-4])\b/i.exec(title)?.[1]) || null;
}

export type FactKind = "entry" | "health" | "money" | "flights" | "safety" | "other";

const KINDS: Array<[FactKind, RegExp]> = [
  ["entry", /visa|passport|entry|permit/i],
  ["health", /health|vaccin|fever|malaria|mosquito|water|medic/i],
  ["money", /cash|money|card|dollar|pay|currency|atm/i],
  ["flights", /flight|nonstop|airline|flies|fly\b/i],
  ["safety", /safe|road|crime|taxi|night|earthquake|storm|embassy|avoid/i]
];

/** Which picture a fact gets, from its own title. */
export function factKind(title: string): FactKind {
  return KINDS.find(([, words]) => words.test(title))?.[0] ?? "other";
}
