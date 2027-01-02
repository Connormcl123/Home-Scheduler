import type { TripFocus, TripFocusFact, TripFocusFlight, TripFocusIdea, TripFocusStay, TripTravelers } from "@mirror-dashboard/shared";
import { config } from "../../config.js";
import { getDb } from "../../db.js";
import { todayIso } from "../../utils/dates.js";
import { findDestinationPhoto } from "../travelDeals.js";
import { activityLink, flightSearchUrl, hotelSearchUrl, rentalSearchUrl } from "./links.js";

/**
 * The one place the family has in mind. The PC keeps looking into it
 * (scripts/research-trip-focus.py): live fares and room rates from Expedia, and
 * what to know and do from the web. This file keeps what was asked for, decides
 * when to look again, checks each answer and builds the booking links.
 */

const CHECK_HOURS = 12;
const RETRY_MINUTES = 60;
const MAX_IDEAS = 12;
const KEEP_CHECKS = 60;
/** Fares and rooms need children's ages; the wall says so wherever a child is counted. */
const CHILD_AGE = 8;

type FocusRow = {
  destination: string;
  start_date: string;
  end_date: string;
  adults: number;
  children: number;
  requested_at: string | null;
  attempted_at: string | null;
  last_error: string | null;
};

type FocusInput = { destination: string; startDate: string; endDate: string; travelers: TripTravelers };

type Research = {
  flights: Array<Omit<TripFocusFlight, "link">>;
  stays: Array<Omit<TripFocusStay, "link">>;
  mustKnow: TripFocusFact[];
  ideas: Array<Omit<TripFocusIdea, "link" | "foundAt">>;
};

const isDate = (value: unknown): value is string =>
  typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(new Date(`${value}T12:00:00`).getTime());

function nightsBetween(startDate: string, endDate: string) {
  return Math.round((new Date(`${endDate}T12:00:00`).getTime() - new Date(`${startDate}T12:00:00`).getTime()) / 86_400_000);
}

/** What was typed on the wall, or the sentence saying what to fix. */
export function cleanFocus(body: any, today = todayIso()): FocusInput | string {
  const destination = typeof body?.destination === "string" ? body.destination.trim().slice(0, 80) : "";
  if (!destination) return "Type where you want to go.";
  if (!isDate(body.startDate) || !isDate(body.endDate)) return "Pick both dates.";
  if (body.startDate <= today) return "The trip has to start after today.";
  const nights = nightsBetween(body.startDate, body.endDate);
  if (nights < 1 || nights > 30) return "Trips can be 1 to 30 nights.";
  const count = (value: unknown, min: number) => Math.min(6, Math.max(min, Math.round(Number(value)) || 0));
  return { destination, startDate: body.startDate, endDate: body.endDate, travelers: { adults: count(body.adults, 1), children: count(body.children, 0) } };
}

/** Results belong to one exact trip, so a change of dates never shows the old dates' prices. */
function keyOf(row: FocusRow) {
  return `${row.destination.toLowerCase()}|${row.start_date}|${row.end_date}|${row.adults}a${row.children}c`;
}

async function focusRow() {
  return (await getDb()).get<FocusRow>("SELECT * FROM trip_focus WHERE id = 1");
}

export async function setFocus(input: FocusInput): Promise<TripFocus | null> {
  await (await getDb()).run(
    `INSERT INTO trip_focus (id, destination, start_date, end_date, adults, children, requested_at) VALUES (1, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET destination = excluded.destination, start_date = excluded.start_date, end_date = excluded.end_date,
       adults = excluded.adults, children = excluded.children, requested_at = excluded.requested_at, last_error = NULL`,
    input.destination, input.startDate, input.endDate, input.travelers.adults, input.travelers.children, new Date().toISOString()
  );
  return getFocus();
}

export async function requestFocusCheck(): Promise<TripFocus | null> {
  await (await getDb()).run("UPDATE trip_focus SET requested_at = ?, last_error = NULL WHERE id = 1", new Date().toISOString());
  return getFocus();
}

/** Asked for on the wall, or the last look is old; after a failure, not again for an hour. */
export function isDue(row: Pick<FocusRow, "start_date" | "requested_at" | "attempted_at" | "last_error">, now: Date): boolean {
  if (row.start_date <= todayIso(now)) return false;
  if (!row.attempted_at) return true;
  if (row.requested_at && row.requested_at > row.attempted_at) return true;
  const minutes = (now.getTime() - new Date(row.attempted_at).getTime()) / 60_000;
  return minutes >= (row.last_error ? RETRY_MINUTES : CHECK_HOURS * 60);
}

type CheckRow = { payload: string; created_at: string };

async function checksFor(row: FocusRow) {
  const rows = await (await getDb()).all<CheckRow[]>("SELECT payload, created_at FROM trip_focus_checks WHERE focus_key = ? ORDER BY id DESC", keyOf(row));
  return rows.map((check) => ({ at: check.created_at, research: JSON.parse(check.payload) as Research }));
}

/** Ideas and facts are about the place, so they outlive a change of dates. */
async function ideasFor(destination: string) {
  const rows = await (await getDb()).all<CheckRow[]>("SELECT payload, created_at FROM trip_focus_checks WHERE destination = ? ORDER BY id DESC", destination.toLowerCase());
  const seen = new Set<string>();
  return rows
    .flatMap((check) => (JSON.parse(check.payload) as Research).ideas.map((idea) => ({ ...idea, foundAt: check.created_at })))
    .filter((idea) => !seen.has(idea.name.toLowerCase()) && seen.add(idea.name.toLowerCase()));
}

const lowestFare = (research: Research) => research.flights.length ? Math.min(...research.flights.map((flight) => flight.pricePerPerson)) : null;

export async function getFocus(now = new Date()): Promise<TripFocus | null> {
  const row = await focusRow();
  if (!row) return null;
  const travelers = { adults: row.adults, children: row.children };
  const dates = { startDate: row.start_date, endDate: row.end_date, travelers };
  const [checks, ideas] = await Promise.all([checksFor(row), ideasFor(row.destination)]);
  const latest = checks[0];
  const fare = latest ? lowestFare(latest.research) : null;
  const earlier = checks.slice(1).map((check) => ({ at: check.at, price: lowestFare(check.research) })).find((check) => check.price !== null && check.price !== fare);

  return {
    destination: row.destination,
    ...dates,
    nights: nightsBetween(row.start_date, row.end_date),
    datesPassed: row.start_date <= todayIso(now),
    waiting: isDue(row, now),
    checkedAt: latest?.at ?? null,
    error: row.last_error,
    flights: (latest?.research.flights ?? []).map((flight) => ({ ...flight, link: flightSearchUrl({ origin: flight.from, destination: flight.to, ...dates }) })),
    stays: (latest?.research.stays ?? []).map((stay) => ({
      ...stay,
      link: `https://www.expedia.com/h${stay.id}.Hotel-Information?chkin=${row.start_date}&chkout=${row.end_date}&rm1=a${row.adults}${`:c${CHILD_AGE}`.repeat(row.children)}`
    })),
    mustKnow: latest?.research.mustKnow ?? [],
    ideas: ideas.slice(0, MAX_IDEAS).map((idea) => ({ ...idea, link: idea.sourceUrl ?? activityLink({ name: idea.name, destination: row.destination, startDate: row.start_date }) })),
    previousFare: fare !== null && earlier ? { at: earlier.at, price: earlier.price as number } : null,
    links: {
      // The airports of the best fare, once there is one: a search can't fly to a whole country.
      flights: flightSearchUrl({ origin: latest?.research.flights[0]?.from ?? config.trips.homeAirport, destination: latest?.research.flights[0]?.to ?? row.destination, ...dates }),
      hotels: hotelSearchUrl({ destination: row.destination, ...dates }),
      rentals: rentalSearchUrl({ destination: row.destination, ...dates })
    }
  };
}

const text = (description: string) => ({ type: "string", description });
const entry = (properties: Record<string, unknown>) => ({ type: "object", properties, required: Object.keys(properties), additionalProperties: false });

const SCHEMA = entry({
  mustKnow: {
    type: "array",
    items: entry({ title: text("The takeaway itself in two to five words, e.g. Visa needed first, or Bring small US cash."), glance: text("The most important specifics in nine words or fewer, no more certain than the detail. For the travel advisory, name the main dangers, never a partial list of places to avoid."), detail: text("One or two short sentences with the specifics."), sourceUrl: text("The exact address of the page this came from.") })
  },
  ideas: {
    type: "array",
    items: entry({
      name: text("The place or experience, in five words or fewer."),
      place: text("The town or region it is in."),
      detail: text("One or two short sentences on why it is worth it and how to get there."),
      photoQuery: text("The Wikipedia article title most likely to have a scenic photo of it."),
      sourceUrl: text("The exact address of a page about it that you found.")
    })
  }
});

type Advisory = { title: string; text: string; link: string };

/**
 * The State Department's own open data: its web pages turn automated readers
 * away, and safety advice should never rest on a news story about it.
 */
export async function officialAdvisory(destination: string, load: typeof fetch = fetch): Promise<Advisory | null> {
  try {
    const response = await load("https://cadataapi.state.gov/api/TravelAdvisories", { signal: AbortSignal.timeout(15_000) });
    if (!response.ok) return null;
    const wanted = destination.toLowerCase();
    const found = ((await response.json()) as Array<{ Title?: string; Link?: string; Summary?: string }>).find((entry) => {
      const country = (entry.Title ?? "").split(" - ")[0].trim().toLowerCase();
      return country && (wanted.includes(country) || country.includes(wanted));
    });
    if (!found?.Title || !found.Link) return null;
    const text = (found.Summary ?? "").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
    return { title: found.Title.trim(), text: text.slice(0, 8000), link: found.Link };
  } catch {
    // Claude looks for it on the web instead.
    return null;
  }
}

/** The PC's errand, or `due: false` when there is nothing to look up yet. */
export async function focusRequest(now = new Date(), advisoryFor = officialAdvisory) {
  const row = await focusRow();
  if (!row || !isDue(row, now)) return { due: false as const };
  const [ideas, advisory] = await Promise.all([ideasFor(row.destination), advisoryFor(row.destination)]);
  const known = ideas.map((idea) => idea.name);
  const party = `${row.adults} adult${row.adults === 1 ? "" : "s"}${row.children ? ` and ${row.children} child${row.children === 1 ? "" : "ren"} (use age ${CHILD_AGE})` : ""}`;
  const prompt = `Research a family trip to ${row.destination}.
Dates: out ${row.start_date}, back ${row.end_date}. Travelling: ${party}, US passports. Home airport: ${config.trips.homeAirport}. Today is ${todayIso(now)}.

1. Flights. Use the Expedia flight search for round trips on exactly those dates, with limit 4, for the whole party. Search once from the home airport and once from the biggest international airport within two hours' drive of it, into the airport that best serves the destination.
2. Stays. Use the Expedia hotel search on exactly those dates, with limit 4, for the whole party, in two or three of the towns most worth staying in.
In both, leave query_text empty and give no details about the travellers beyond their number and the child ages.
Those results are read straight from the searches, so do not repeat prices in your answer.
3. What to know before going. Search the web and read the pages, official ones first. Give four to six facts: the current US State Department advisory level and the areas it says to avoid, the visa or entry rules for US citizens, which airlines fly there now, health, and money or payments. Say what changed recently. Only state what a page you read says, and where pages disagree go with the official or newest one. Leave out anything you could not confirm rather than describing the search.
4. Ideas. Find ${known.length ? 3 : 6} places or experiences a family would love there. Leave out anywhere the State Department says not to travel to. Draw on several different pages.${known.length ? ` These are already on the list, so find different ones: ${known.slice(0, 40).join("; ")}.` : ""}

${advisory ? `The State Department's current advisory, straight from its own data. If it is for this trip's country, make it the first fact, with the areas to avoid and anything it says about recent events, and use ${advisory.link} as its sourceUrl:
<advisory>
${advisory.title}
${advisory.text}
</advisory>

` : ""}Copy each sourceUrl exactly from a page you found. Write for a screen read across a kitchen: short, plain and specific.`;
  return { due: true as const, key: keyOf(row), prompt, schema: SCHEMA };
}

const MAX_TEXT = 600;
const isText = (value: unknown): value is string => typeof value === "string" && Boolean(value.trim()) && value.length <= MAX_TEXT;
const textOr = (value: unknown, fallback: string) => (isText(value) ? value : fallback);
const isPrice = (value: unknown): value is number => typeof value === "number" && value > 0 && value < 100_000;
const isCode = (value: unknown): value is string => typeof value === "string" && /^[A-Z]{3}$/.test(value);
const isWebPage = (value: unknown): value is string => typeof value === "string" && value.length <= 500 && /^https:\/\/[^\s/]+\.[^\s]+$/.test(value);
const list = (value: unknown, max: number): any[] => (Array.isArray(value) ? value.filter((item) => item && typeof item === "object").slice(0, max) : []);
const numberOr = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : null);

function cleanLeg(leg: any) {
  return leg && isText(leg.departs) && isText(leg.arrives) && isText(leg.duration) && isText(leg.stops)
    ? { departs: leg.departs, arrives: leg.arrives, duration: leg.duration, stops: leg.stops }
    : null;
}

/** Keeps every entry that is complete and drops the rest; null when nothing useful came back. */
export function cleanResearch(raw: any): Research | null {
  const flights = list(raw?.flights, 6).flatMap((flight, index) => {
    const [out, back] = [cleanLeg(flight.out), cleanLeg(flight.back)];
    return out && back && isText(flight.airline) && isCode(flight.from) && isCode(flight.to) && isPrice(flight.pricePerPerson)
      ? [{ id: `flight-${index + 1}`, airline: flight.airline, from: flight.from, to: flight.to, fromCity: textOr(flight.fromCity, flight.from), toCity: textOr(flight.toCity, flight.to), out, back, pricePerPerson: flight.pricePerPerson }]
      : [];
  });
  const stays = list(raw?.stays, 9).flatMap((stay) =>
    /^\d{1,12}$/.test(String(stay.id)) && isText(stay.name) && isText(stay.place) && isPrice(stay.nightlyPrice) && isPrice(stay.totalPrice)
      ? [{ id: String(stay.id), name: stay.name, place: stay.place, nightlyPrice: stay.nightlyPrice, totalPrice: stay.totalPrice, guestRating: numberOr(stay.guestRating), reviews: numberOr(stay.reviews) }]
      : []
  );
  const mustKnow = list(raw?.mustKnow, 6).flatMap((fact) =>
    isText(fact.title) && isText(fact.detail) && isWebPage(fact.sourceUrl) ? [{ title: fact.title, glance: textOr(fact.glance, ""), detail: fact.detail, sourceUrl: fact.sourceUrl }] : []
  );
  const ideas = list(raw?.ideas, 6).flatMap((idea) =>
    isText(idea.name) && isText(idea.place) && isText(idea.detail)
      ? [{ name: idea.name, place: idea.place, detail: idea.detail, photoQuery: isText(idea.photoQuery) ? idea.photoQuery : idea.name, sourceUrl: isWebPage(idea.sourceUrl) ? idea.sourceUrl : null, imageUrl: null }]
      : []
  );
  if (!flights.length && !stays.length && !mustKnow.length) return null;
  return { flights, stays, mustKnow, ideas };
}

/** Records what the PC found, or why it could not look. False when the trip was changed meanwhile. */
export async function saveFocusCheck(key: unknown, result: { research: Research } | { error: string }, now = new Date(), findPhoto = findDestinationPhoto): Promise<boolean> {
  const row = await focusRow();
  if (!row || keyOf(row) !== key) return false;
  const db = await getDb();
  const at = now.toISOString();
  if ("research" in result) {
    const ideas = await Promise.all(result.research.ideas.map(async ({ photoQuery, ...idea }: any) => ({
      ...idea,
      imageUrl: (await findPhoto(photoQuery)) ?? (await findPhoto(`${idea.place}, ${row.destination}`))
    })));
    await db.run("INSERT INTO trip_focus_checks (focus_key, destination, payload, created_at) VALUES (?, ?, ?, ?)",
      key, row.destination.toLowerCase(), JSON.stringify({ ...result.research, ideas }), at);
    await db.run("DELETE FROM trip_focus_checks WHERE id NOT IN (SELECT id FROM trip_focus_checks ORDER BY id DESC LIMIT ?)", KEEP_CHECKS);
  }
  await db.run("UPDATE trip_focus SET attempted_at = ?, last_error = ? WHERE id = 1", at, "error" in result ? result.error.slice(0, 200) : null);
  return true;
}
