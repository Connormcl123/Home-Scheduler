import { type FormEvent, type ReactNode, useState } from "react";
import { BedDouble, Info, MapPin, Pencil, Plane, RefreshCw, type LucideIcon } from "lucide-react";
import type { TripFocus } from "@mirror-dashboard/shared";
import { checkTripFocus, saveTripFocus } from "../api";
import { SlideQr } from "../SlideQr";
import { dollars, fareChange, focusDates, focusParty, focusStatus } from "./focusText";

type Opened = { title: string; detail: string; link: string; scan: string };

/** The one place the family has in mind: live fares and rooms, what to know first, and ideas that build up over time. */
export function TripFocusPanel({ trip, failed, onChange }: { trip: TripFocus | null; failed: boolean; onChange: (trip: TripFocus) => void }) {
  const [editing, setEditing] = useState(false);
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

  const change = fareChange(trip);
  const kids = trip.travelers.children > 0;

  async function lookAgain() {
    try {
      onChange(await checkTripFocus());
      setError(null);
    } catch {
      setError("Couldn't ask for a new look. Try again.");
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-5">
      <header className="flex shrink-0 pt-2 items-start justify-between gap-6">
        <div className="min-w-0">
          <h1 className="truncate font-display text-6xl leading-none text-amb-ink">{trip.destination}</h1>
          <p className="mt-2 text-2xl text-amb-ink">{focusDates(trip)}, {focusParty(trip.travelers)}</p>
          <p className={`mt-1 text-xl ${error ? "font-semibold text-rose-700 dark:text-rose-300" : "text-amb-muted"}`} role="status">{error ?? focusStatus(trip, new Date())}</p>
        </div>
        <div className="flex shrink-0 gap-3">
          <button onClick={() => void lookAgain()} disabled={trip.waiting || trip.datesPassed} className="touch-button gap-3 bg-amb-card px-6 text-amb-ink disabled:opacity-50">
            <RefreshCw className="h-6 w-6" />Look again
          </button>
          <button onClick={() => setEditing(true)} className="touch-button gap-3 bg-amb-card px-6 text-amb-ink">
            <Pencil className="h-6 w-6" />Change trip
          </button>
        </div>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain pr-2">
        {trip.summary && <p className="max-w-[75ch] text-2xl leading-snug text-amb-ink">{trip.summary}</p>}

        <div className="mt-5 grid grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] items-start gap-5">
          <div className="space-y-5">
            <Group icon={Plane} title="Flights" aside={change}>
              {trip.flights.map((flight) => (
                <Row
                  key={flight.id}
                  title={`${flight.airline}, ${flight.fromCity} to ${flight.toCity}`}
                  price={`${dollars(flight.pricePerPerson)} each`}
                  lines={[
                    `Out ${flight.out.departs} to ${flight.out.arrives}, ${flight.out.stops}, ${flight.out.duration}`,
                    `Back ${flight.back.departs} to ${flight.back.arrives}, ${flight.back.stops}, ${flight.back.duration}`
                  ]}
                  onOpen={() => setOpened({
                    title: `${flight.airline}, ${flight.fromCity} to ${flight.toCity}`,
                    detail: `${dollars(flight.pricePerPerson)} each, round trip, when Expedia was last checked. The code opens Google Flights for the same dates.`,
                    link: flight.link,
                    scan: "Scan for live fares"
                  })}
                />
              ))}
              <More
                empty={trip.checkedAt && !trip.flights.length ? "Expedia had no flights for these dates." : null}
                label="Compare every airline"
                onOpen={() => setOpened({ title: `Flights to ${trip.destination}`, detail: "Google Flights with your dates filled in. Some airlines don't sell through Expedia.", link: trip.links.flights, scan: "Scan to compare fares" })}
              />
            </Group>

            <Group icon={BedDouble} title="Places to stay">
              {trip.stays.map((stay) => (
                <Row
                  key={stay.id}
                  title={stay.name}
                  price={`${dollars(stay.nightlyPrice)} a night`}
                  lines={[`${stay.place}${stay.guestRating ? `, rated ${stay.guestRating} of 10${stay.reviews ? ` by ${stay.reviews} guests` : ""}` : ""}. ${dollars(stay.totalPrice)} for ${trip.nights} nights with taxes`]}
                  onOpen={() => setOpened({
                    title: stay.name,
                    detail: `${dollars(stay.totalPrice)} for ${trip.nights} nights with taxes, when Expedia was last checked. Expedia may not keep your dates, so set ${focusDates(trip)} on its page.`,
                    link: stay.link,
                    scan: "Scan to see it on Expedia"
                  })}
                />
              ))}
              <More
                empty={trip.checkedAt && !trip.stays.length ? "Expedia had no rooms for these dates." : null}
                label="Look at whole homes"
                onOpen={() => setOpened({ title: `Homes in ${trip.destination}`, detail: "Airbnb with your dates filled in.", link: trip.links.rentals, scan: "Scan to browse homes" })}
              />
            </Group>
            {kids && trip.checkedAt && <p className="text-lg text-amb-muted">Prices count each child as age 8. Real ages can change them.</p>}
          </div>

          <Group icon={Info} title="Know before you go">
            {trip.mustKnow.map((fact) => (
              <Row
                key={fact.title}
                title={fact.title}
                lines={[fact.detail]}
                onOpen={() => setOpened({ title: fact.title, detail: fact.detail, link: fact.sourceUrl, scan: "Scan to read the source" })}
              />
            ))}
            {!trip.mustKnow.length && <p className="px-6 pb-5 text-xl text-amb-muted">{trip.checkedAt ? "Nothing found yet." : "Entry rules and safety advice will be here."}</p>}
          </Group>
        </div>

        {trip.ideas.length > 0 && (
          <section className="mt-7 pb-4">
            <Heading icon={MapPin} title="Ideas" />
            <div className="mt-4 grid grid-cols-3 gap-5">
              {trip.ideas.map((idea) => (
                <button
                  key={idea.name}
                  onClick={() => setOpened({ title: idea.name, detail: idea.detail, link: idea.link, scan: idea.sourceUrl ? "Scan to read more" : "Scan to look it up" })}
                  className="flex flex-col overflow-hidden rounded-[24px] bg-amb-card text-left active:scale-[0.99]"
                >
                  {idea.imageUrl && (
                    <img src={idea.imageUrl} alt="" loading="lazy" decoding="async" className="h-44 w-full object-cover" onError={(event) => { event.currentTarget.style.display = "none"; }} />
                  )}
                  <span className="block p-5">
                    <span className="block text-2xl font-semibold leading-tight text-amb-ink">{idea.name}</span>
                    <span className="mt-1 block text-lg text-amb-muted">{idea.place}</span>
                    <span className="mt-2 block text-xl leading-snug text-amb-ink">{idea.detail}</span>
                  </span>
                </button>
              ))}
            </div>
          </section>
        )}
      </div>

      {editing && <FocusForm trip={trip} onClose={() => setEditing(false)} onSaved={onChange} />}
      {opened && (
        <Sheet title={opened.title} onClose={() => setOpened(null)}>
          <p className="mt-3 text-2xl leading-snug text-amb-ink">{opened.detail}</p>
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

function Heading({ icon: Icon, title }: { icon: LucideIcon; title: string }) {
  return <h2 className="flex items-center gap-3 text-2xl font-semibold text-amb-ink"><Icon className="h-6 w-6 text-amb-muted" />{title}</h2>;
}

function Group({ icon, title, aside, children }: { icon: LucideIcon; title: string; aside?: string | null; children: ReactNode }) {
  return (
    <section className="overflow-hidden rounded-[28px] border border-amb-border bg-amb-card">
      <div className="flex items-baseline justify-between gap-4 px-6 pb-3 pt-5">
        <Heading icon={icon} title={title} />
        {aside && <p className="text-xl font-semibold text-amb-ink">{aside}</p>}
      </div>
      <div className="divide-y divide-amb-border">{children}</div>
    </section>
  );
}

function Row({ title, price, lines, onOpen }: { title: string; price?: string; lines: string[]; onOpen: () => void }) {
  return (
    <button onClick={onOpen} className="block w-full px-6 py-4 text-left active:bg-amb-well">
      <span className="flex items-baseline justify-between gap-4">
        <span className="text-2xl font-semibold leading-tight text-amb-ink">{title}</span>
        {price && <span className="shrink-0 text-2xl tabular-nums text-amb-ink">{price}</span>}
      </span>
      {lines.map((line) => <span key={line} className="mt-1 block text-xl leading-snug text-amb-muted">{line}</span>)}
    </button>
  );
}

function More({ empty, label, onOpen }: { empty: string | null; label: string; onOpen: () => void }) {
  return (
    <div className="flex min-h-16 items-center justify-between gap-4 px-6 py-2">
      <p className="text-xl text-amb-muted">{empty}</p>
      <button onClick={onOpen} className="min-h-12 text-xl font-semibold text-amb-ink underline underline-offset-4 active:opacity-60">{label}</button>
    </div>
  );
}

function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-6" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label={title} className="max-h-full w-full max-w-3xl overflow-y-auto rounded-[28px] bg-amb-sheet p-8" onClick={(event) => event.stopPropagation()}>
        <h2 className="font-display text-[40px] leading-tight text-amb-ink">{title}</h2>
        {children}
      </div>
    </div>
  );
}

function FocusForm({ trip, onClose, onSaved }: { trip: TripFocus | null; onClose: () => void; onSaved: (trip: TripFocus) => void }) {
  const [destination, setDestination] = useState(trip?.destination ?? "");
  const [startDate, setStartDate] = useState(trip?.startDate ?? "");
  const [endDate, setEndDate] = useState(trip?.endDate ?? "");
  const [adults, setAdults] = useState(trip?.travelers.adults ?? 2);
  const [children, setChildren] = useState(trip?.travelers.children ?? 0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    try {
      onSaved(await saveTripFocus({ destination, startDate, endDate, adults, children }));
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "The trip couldn't be saved. Try again.");
      setBusy(false);
    }
  }

  const label = "block text-xl font-semibold text-amb-ink";
  return (
    <Sheet title={trip ? "Change trip" : "Choose a place"} onClose={onClose}>
      <form onSubmit={(event) => void save(event)} className="mt-5 grid grid-cols-2 gap-5">
        <label className={`${label} col-span-2`}>Place
          <input value={destination} onChange={(event) => setDestination(event.target.value)} className="touch-input mt-2 w-full" placeholder="A country, city or island" />
        </label>
        <label className={label}>Leave
          <input type="date" value={startDate} onChange={(event) => setStartDate(event.target.value)} className="touch-input mt-2 w-full" />
        </label>
        <label className={label}>Come home
          <input type="date" value={endDate} min={startDate || undefined} onChange={(event) => setEndDate(event.target.value)} className="touch-input mt-2 w-full" />
        </label>
        <Count label="Adults" value={adults} min={1} onChange={setAdults} />
        <Count label="Children" value={children} min={0} onChange={setChildren} />
        {error && <p role="alert" className="col-span-2 text-xl font-semibold text-rose-700 dark:text-rose-300">{error}</p>}
        <button type="button" onClick={onClose} className="touch-button bg-amb-well text-amb-ink">Cancel</button>
        <button type="submit" disabled={busy} className="touch-button bg-amb-accent text-amb-accent-ink disabled:opacity-50">{busy ? "Saving..." : "Save and look"}</button>
      </form>
    </Sheet>
  );
}

function Count({ label, value, min, onChange }: { label: string; value: number; min: number; onChange: (value: number) => void }) {
  const step = "h-16 w-16 rounded-2xl bg-amb-well text-3xl text-amb-ink active:scale-95 disabled:opacity-40";
  return (
    <div role="group" aria-label={label}>
      <p className="text-xl font-semibold text-amb-ink">{label}</p>
      <div className="mt-2 flex items-center gap-4">
        <button type="button" disabled={value <= min} onClick={() => onChange(value - 1)} aria-label={`Fewer ${label.toLowerCase()}`} className={step}>-</button>
        <span className="w-10 text-center text-3xl tabular-nums text-amb-ink">{value}</span>
        <button type="button" disabled={value >= 6} onClick={() => onChange(value + 1)} aria-label={`More ${label.toLowerCase()}`} className={step}>+</button>
      </div>
    </div>
  );
}
