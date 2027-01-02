import { type FormEvent, type ReactNode, useState } from "react";
import type { TripFocus } from "@mirror-dashboard/shared";
import { saveTripFocus } from "../api";

export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-6" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label={title} className="max-h-full w-full max-w-3xl overflow-y-auto rounded-[28px] bg-amb-sheet p-8" onClick={(event) => event.stopPropagation()}>
        <h2 className="font-display text-[40px] leading-tight text-amb-ink">{title}</h2>
        {children}
      </div>
    </div>
  );
}

export function FocusForm({ trip, onClose, onSaved }: { trip: TripFocus | null; onClose: () => void; onSaved: (trip: TripFocus) => void }) {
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
