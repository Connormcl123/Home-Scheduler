import { type ReactNode, useState } from "react";
import { Banknote, BedDouble, CalendarDays, ChevronLeft, ChevronRight, HeartPulse, Info, type LucideIcon, Pencil, Plane, RefreshCw, ShieldAlert, Stamp, Star, Users } from "lucide-react";
import type { TripFocus } from "@mirror-dashboard/shared";
import { checkTripFocus } from "../api";
import { SlideQr } from "../SlideQr";
import {
  advisoryLevel, cheapestByTown, daysToGo, dollars, type FactKind, factKind, fareChange, focusDates, focusParty, focusStatus, isCheapest, photoOfTheDay, stopCities
} from "./focusText";
import { FocusForm, Sheet } from "./TripFocusForm";

type Flight = TripFocus["flights"][number];
type Stay = TripFocus["stays"][number];
type Fact = TripFocus["mustKnow"][number];
type Opened = { title: string; lines: string[]; link: string; scan: string };

const FACT_ICONS: Record<FactKind, LucideIcon> = { entry: Stamp, health: HeartPulse, money: Banknote, flights: Plane, safety: ShieldAlert, other: Info };
const IDEAS_PER_PAGE = 5;

/**
 * The one place the family has in mind, on one screen: how soon, what it costs
 * to fly and stay, what to sort out, and what is there. Anything that takes a
 * sentence waits behind a tap.
 */
export function TripFocusPanel({ trip, failed, onChange }: { trip: TripFocus | null; failed: boolean; onChange: (trip: TripFocus) => void }) {
  const [editing, setEditing] = useState(false);
  const [listing, setListing] = useState(false);
  const [opened, setOpened] = useState<Opened | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!trip) {
    return (
      <div className="flex flex-1 flex-col items-start gap-5 rounded-[28px] border border-amb-border bg-amb-card p-8">
        <h2 className="font-display text-5xl text-amb-ink">Where do you want to go?</h2>
        <p className="max-w-[60ch] text-2xl text-amb-muted">
          {failed ? "The trip couldn't load. Trying again shortly." : "Name a place and dates, and this page keeps finding flights, stays and ideas for it."}
        </p>
        <button onClick={() => setEditing(true)} className="touch-button bg-amb-accent px-8 text-amb-accent-ink">Choose a place</button>
        {editing && <FocusForm trip={null} onClose={() => setEditing(false)} onSaved={onChange} />}
      </div>
    );
  }

  const ages = trip.travelers.children ? ["Counts each child as age 8, so real ages can change the price."] : [];

  async function lookAgain() {
    try {
      onChange(await checkTripFocus());
      setError(null);
    } catch {
      setError("Couldn't ask for a new look. Try again.");
    }
  }

  const openFlight = (flight: Flight) => setOpened({
    title: `${flight.airline}, ${dollars(flight.pricePerPerson)} each`,
    lines: [
      `Out: ${flight.out.departs} to ${flight.out.arrives}, ${flight.out.stops}, ${flight.out.duration}`,
      `Back: ${flight.back.departs} to ${flight.back.arrives}, ${flight.back.stops}, ${flight.back.duration}`,
      "Round trip, when Expedia was last checked. The code opens Google Flights for the same dates.",
      ...ages
    ],
    link: flight.link,
    scan: "Scan for live fares"
  });

  const openStay = (stay: Stay) => {
    setListing(false);
    setOpened({
      title: stay.name,
      lines: [
        `${dollars(stay.totalPrice)} for ${trip.nights} nights in ${stay.place}, with taxes`,
        ...(stay.guestRating ? [`Rated ${stay.guestRating} of 10${stay.reviews ? ` by ${stay.reviews} ${stay.reviews === 1 ? "guest" : "guests"}` : ""}`] : []),
        `Expedia may not keep your dates, so set ${focusDates(trip)} on its page.`,
        ...ages
      ],
      link: stay.link,
      scan: "Scan to see it on Expedia"
    });
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overscroll-contain">
      <Hero trip={trip} status={error ?? focusStatus(trip, new Date())} onLook={() => void lookAgain()} onEdit={() => setEditing(true)} />

      <div className="grid flex-1 grid-cols-[minmax(0,1.25fr)_minmax(0,0.9fr)_minmax(0,1.05fr)] gap-4">
        <Panel
          icon={Plane}
          title="Flights"
          aside={fareChange(trip)}
          action="All airlines"
          onAction={() => setOpened({ title: `Flights to ${trip.destination}`, lines: ["Google Flights with your dates filled in. Some airlines don't sell through Expedia."], link: trip.links.flights, scan: "Scan to compare fares" })}
        >
          {trip.flights.slice(0, 3).map((flight) => <FlightRow key={flight.id} flight={flight} cheapest={isCheapest(flight, trip.flights)} onOpen={() => openFlight(flight)} />)}
          {!trip.flights.length && <Empty>{trip.checkedAt ? "Expedia had no flights for these dates." : "Fares will be here soon."}</Empty>}
        </Panel>

        <Panel icon={BedDouble} title="Stays from" action={trip.stays.length ? `All ${trip.stays.length}` : undefined} onAction={() => setListing(true)}>
          {cheapestByTown(trip.stays).slice(0, 3).map((stay) => (
            <button key={stay.id} onClick={() => openStay(stay)} className="flex w-full flex-1 items-center justify-between gap-4 px-6 text-left active:bg-amb-well">
              <span className="min-w-0">
                <span className="block truncate text-3xl font-bold text-amb-ink">{stay.place}</span>
                <span className="mt-1 flex items-center gap-2 text-xl text-amb-muted"><Rating stay={stay} /><span className="truncate">{stay.name}</span></span>
              </span>
              <Price value={stay.nightlyPrice} unit="a night" />
            </button>
          ))}
          {!trip.stays.length && <Empty>{trip.checkedAt ? "Expedia had no rooms for these dates." : "Room rates will be here soon."}</Empty>}
        </Panel>

        <MustKnow facts={trip.mustKnow} checked={Boolean(trip.checkedAt)} onOpen={(fact) => setOpened({ title: fact.title, lines: [fact.detail], link: fact.sourceUrl, scan: "Scan to read the source" })} />
      </div>

      {trip.ideas.length > 0 && (
        <Ideas key={trip.destination} ideas={trip.ideas} onOpen={(idea) => setOpened({ title: idea.name, lines: [idea.place, idea.detail], link: idea.link, scan: idea.sourceUrl ? "Scan to read more" : "Scan to look it up" })} />
      )}

      {editing && <FocusForm trip={trip} onClose={() => setEditing(false)} onSaved={onChange} />}
      {listing && (
        <Sheet title={`Stays in ${trip.destination}`} onClose={() => setListing(false)}>
          <div className="mt-4 divide-y divide-amb-border">
            {trip.stays.map((stay) => (
              <button key={stay.id} onClick={() => openStay(stay)} className="flex min-h-20 w-full items-center justify-between gap-4 py-3 text-left active:bg-amb-well">
                <span className="min-w-0">
                  <span className="block truncate text-2xl font-bold text-amb-ink">{stay.name}</span>
                  <span className="flex items-center gap-2 text-xl text-amb-muted"><Rating stay={stay} />{stay.place}</span>
                </span>
                <Price value={stay.nightlyPrice} unit="a night" />
              </button>
            ))}
          </div>
          <div className="mt-6 grid grid-cols-2 gap-4">
            <button
              onClick={() => { setListing(false); setOpened({ title: `Homes in ${trip.destination}`, lines: ["Airbnb with your dates filled in."], link: trip.links.rentals, scan: "Scan to browse homes" }); }}
              className="touch-button bg-amb-well text-amb-ink"
            >
              Whole homes instead
            </button>
            <button onClick={() => setListing(false)} className="touch-button bg-amb-accent text-amb-accent-ink">Done</button>
          </div>
        </Sheet>
      )}
      {opened && (
        <Sheet title={opened.title} onClose={() => setOpened(null)}>
          <div className="mt-3 space-y-2">
            {opened.lines.map((line) => <p key={line} className="text-2xl leading-snug text-amb-ink">{line}</p>)}
          </div>
          <div className="mt-6 flex items-center gap-6">
            <SlideQr url={opened.link} label={opened.scan} />
            <p className="text-xl text-amb-muted">{new URL(opened.link).hostname.replace(/^www\./, "")}</p>
          </div>
          <button onClick={() => setOpened(null)} className="touch-button mt-7 w-full bg-amb-accent text-amb-accent-ink">Done</button>
        </Sheet>
      )}
    </div>
  );
}

/** The place itself behind its name, with the countdown as the one big number. */
function Hero({ trip, status, onLook, onEdit }: { trip: TripFocus; status: string; onLook: () => void; onEdit: () => void }) {
  const now = new Date();
  const photo = photoOfTheDay(trip, now);
  const days = daysToGo(trip.startDate, now);
  const button = "touch-button gap-3 bg-white px-6 text-slate-900";
  return (
    <header className="relative flex min-h-[210px] shrink-0 items-end justify-between gap-8 overflow-hidden rounded-[28px] bg-sky-900 px-7 py-5 text-white">
      {photo && <img src={photo} alt="" decoding="async" className="absolute inset-0 h-full w-full object-cover" onError={(event) => { event.currentTarget.style.display = "none"; }} />}
      <div className="absolute inset-0 bg-gradient-to-r from-slate-950/85 via-slate-950/55 to-slate-950/30" />
      <div className="relative min-w-0">
        <h1 className="truncate pb-1 font-display text-8xl leading-none">{trip.destination}</h1>
        <p className="mt-3 flex flex-wrap items-center gap-x-8 gap-y-2 text-2xl font-semibold">
          <span className="flex items-center gap-3"><CalendarDays className="h-7 w-7" />{focusDates(trip)}</span>
          <span className="flex items-center gap-3"><Users className="h-7 w-7" />{focusParty(trip.travelers)}</span>
        </p>
        <p className="mt-2 text-xl text-white/90" role="status">{status}</p>
      </div>
      <div className="relative flex shrink-0 items-end gap-8">
        {days > 0 && (
          <p className="text-right">
            <span className="block font-display text-8xl leading-none tabular-nums">{days}</span>
            <span className="mt-1 block text-2xl font-semibold">{days === 1 ? "day to go" : "days to go"}</span>
          </p>
        )}
        <div className="flex flex-col gap-3">
          <button onClick={onLook} disabled={trip.waiting || trip.datesPassed} className={button}>
            <RefreshCw className={`h-6 w-6 ${trip.waiting ? "motion-safe:animate-spin" : ""}`} />Look again
          </button>
          <button onClick={onEdit} className={button}><Pencil className="h-6 w-6" />Change trip</button>
        </div>
      </div>
    </header>
  );
}

function Panel({ icon: Icon, title, aside, action, onAction, children }: { icon: LucideIcon; title: string; aside?: string | null; action?: string; onAction?: () => void; children: ReactNode }) {
  return (
    <section className="flex min-h-[380px] flex-col overflow-hidden rounded-[28px] border border-amb-border bg-amb-card">
      <div className="flex min-h-16 shrink-0 items-center justify-between gap-4 px-6 pt-2">
        <h2 className="flex items-center gap-3 text-2xl font-bold text-amb-ink"><Icon className="h-7 w-7 text-amb-accent" />{title}</h2>
        {aside && <p className="truncate text-xl font-semibold text-amb-ink">{aside}</p>}
        {action && <button onClick={onAction} className="min-h-12 shrink-0 text-xl font-semibold text-amb-ink underline underline-offset-4 active:opacity-60">{action}</button>}
      </div>
      <div className="flex flex-1 flex-col divide-y divide-amb-border">{children}</div>
    </section>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="px-6 py-4 text-2xl text-amb-muted">{children}</p>;
}

function Price({ value, unit }: { value: number; unit: string }) {
  return (
    <span className="shrink-0 text-right">
      <span className="block text-4xl font-bold leading-none tabular-nums text-amb-ink">{dollars(value)}</span>
      <span className="mt-1 block text-xl text-amb-muted">{unit}</span>
    </span>
  );
}

/** Stars only once enough people have rated it to mean something. */
function Rating({ stay }: { stay: Stay }) {
  if (!stay.guestRating) return null;
  if ((stay.reviews ?? 0) < 5) return <span className="shrink-0">Few reviews</span>;
  return <span className="flex shrink-0 items-center gap-1 font-bold text-amb-ink"><Star className="h-5 w-5 fill-amber-500 text-amber-500" aria-hidden />{stay.guestRating}<span className="sr-only"> of 10</span></span>;
}

/** One way there, drawn: a line from home to the destination with a mark at each stop. */
function FlightRow({ flight, cheapest, onOpen }: { flight: Flight; cheapest: boolean; onOpen: () => void }) {
  const stops = stopCities(flight.out.stops);
  return (
    <button onClick={onOpen} className="flex w-full flex-1 items-center gap-8 px-6 py-2 text-left active:bg-amb-well">
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-3">
          <span className="truncate text-2xl font-bold text-amb-ink">{flight.airline}</span>
          {cheapest && <span className="shrink-0 rounded-full bg-amb-accent px-4 py-1 text-xl font-semibold text-amb-accent-ink">Cheapest</span>}
          <span className="ml-auto shrink-0 text-xl font-semibold text-amb-ink">{flight.out.duration}</span>
        </span>
        <span className="relative mt-3 flex items-center justify-between" aria-hidden>
          <span className="absolute inset-x-1 h-1 rounded-full bg-amb-accent opacity-40" />
          <span className="relative h-5 w-5 rounded-full bg-amb-accent" />
          {stops.map((stop) => <span key={stop} className="relative h-5 w-5 rounded-full border-4 border-amb-accent bg-white" />)}
          <span className="relative h-5 w-5 rounded-full bg-amb-accent" />
        </span>
        <span className="mt-1 flex justify-between gap-3 text-xl text-amb-muted">
          <span className="font-semibold text-amb-ink">{flight.fromCity}</span>
          {stops.map((stop) => <span key={stop}>{stop}</span>)}
          <span className="font-semibold text-amb-ink">{flight.toCity}</span>
        </span>
      </span>
      <Price value={flight.pricePerPerson} unit="each" />
    </button>
  );
}

// The State Department's own colours for its four levels.
const LEVEL_COLORS = ["bg-sky-600", "bg-yellow-400", "bg-orange-500", "bg-red-600"];

/** The safety level leads; the rest is a picture and a few words each. */
function MustKnow({ facts, checked, onOpen }: { facts: Fact[]; checked: boolean; onOpen: (fact: Fact) => void }) {
  const advisory = facts.find((fact) => advisoryLevel(fact.title));
  const level = advisory ? advisoryLevel(advisory.title) : null;
  const rest = facts.filter((fact) => fact !== advisory);
  return (
    <Panel icon={Info} title="Know first">
      {advisory && level && (
        <button onClick={() => onOpen(advisory)} className="w-full px-6 pb-4 pt-1 text-left active:bg-amb-well">
          <span className="flex items-baseline justify-between gap-4">
            <span className="text-3xl font-bold text-amb-ink">{advisory.title.replace(/^.*?level \d\W*/i, "") || "US travel advisory"}</span>
            <span className="shrink-0 text-xl font-semibold text-amb-ink">Level {level} of 4</span>
          </span>
          <span className="mt-3 grid grid-cols-4 gap-2" aria-hidden>
            {LEVEL_COLORS.map((_, index) => <span key={index} className={`h-4 rounded-full ${index < level ? LEVEL_COLORS[level - 1] : "bg-amb-ink opacity-15"}`} />)}
          </span>
          {advisory.glance && <span className="mt-2 block text-xl leading-snug text-amb-ink">{advisory.glance}</span>}
        </button>
      )}
      {rest.length > 0 && (
        <div className="grid flex-1 grid-cols-2">
          {rest.map((fact) => {
            const Icon = FACT_ICONS[factKind(fact.title)];
            return (
              <button key={fact.title} onClick={() => onOpen(fact)} className="flex min-h-20 items-center gap-4 px-6 py-2 text-left active:bg-amb-well">
                <Icon className="h-9 w-9 shrink-0 text-amb-accent" strokeWidth={1.75} />
                <span className="text-2xl font-bold leading-tight text-amb-ink">{fact.title}</span>
              </button>
            );
          })}
        </div>
      )}
      {!facts.length && <Empty>{checked ? "Nothing found yet." : "Entry rules and safety advice will be here soon."}</Empty>}
    </Panel>
  );
}

/** Photos five at a time. Arrows, because the wall's touchscreen can't swipe sideways. */
function Ideas({ ideas, onOpen }: { ideas: TripFocus["ideas"]; onOpen: (idea: TripFocus["ideas"][number]) => void }) {
  const [page, setPage] = useState(0);
  const pages = Math.ceil(ideas.length / IDEAS_PER_PAGE);
  const shown = Math.min(page, pages - 1);
  const arrow = "grid w-16 shrink-0 place-items-center rounded-2xl bg-amb-card text-amb-ink active:scale-95 disabled:opacity-30";
  return (
    <section aria-label="Ideas" className="flex h-[230px] shrink-0 gap-3">
      {pages > 1 && <button onClick={() => setPage(shown - 1)} disabled={shown === 0} aria-label="Earlier ideas" className={arrow}><ChevronLeft className="h-9 w-9" /></button>}
      <div className="grid min-w-0 flex-1 grid-cols-5 gap-3">
        {ideas.slice(shown * IDEAS_PER_PAGE, (shown + 1) * IDEAS_PER_PAGE).map((idea) => (
          <button key={idea.name} onClick={() => onOpen(idea)} className="relative flex items-end overflow-hidden rounded-[24px] bg-sky-900 text-left text-white active:scale-[0.98]">
            {idea.imageUrl && <img src={idea.imageUrl} alt="" decoding="async" className="absolute inset-0 h-full w-full object-cover" onError={(event) => { event.currentTarget.style.display = "none"; }} />}
            <span className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/40 to-transparent" />
            <span className="relative block p-4">
              <span className="line-clamp-2 text-2xl font-bold leading-tight">{idea.name}</span>
              <span className="mt-1 line-clamp-1 text-xl">{idea.place}</span>
            </span>
          </button>
        ))}
      </div>
      {pages > 1 && <button onClick={() => setPage(shown + 1)} disabled={shown === pages - 1} aria-label="More ideas" className={arrow}><ChevronRight className="h-9 w-9" /></button>}
    </section>
  );
}
