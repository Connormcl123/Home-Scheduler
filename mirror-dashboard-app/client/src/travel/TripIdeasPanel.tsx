import { useEffect, useState } from "react";
import { CalendarDays, Car, Check, ChevronLeft, ChevronRight, Clock3, type LucideIcon, Plane, RefreshCw } from "lucide-react";
import type { TravelDeal, TravelDealsResponse } from "@mirror-dashboard/shared";
import { fetchTravelDeals, refreshTravelDeals } from "../api";
import { DealCarousel } from "./DealCarousel";
import { dealAccent } from "./dealAccent";
import { budgetBars, byCost, shortLength, shortPlace, writtenOn } from "./ideaText";
import { TripIdeaDetail } from "./TripIdeaDetail";

const sorted = (data: TravelDealsResponse) => ({ ...data, deals: byCost(data.deals) });

/**
 * The carousel chooses, the rest of the page answers: what the trip in front
 * costs, how long it takes and what you would do there, with every idea below
 * to compare by price.
 */
export function TripIdeasPanel({ focusDealId }: { focusDealId?: number | null }) {
  const [state, setState] = useState<TravelDealsResponse | null>(null);
  const [index, setIndex] = useState(0);
  const [expanded, setExpanded] = useState<TravelDeal | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    fetchTravelDeals()
      .then((response) => {
        const data = sorted(response);
        setState(data);
        // Arriving from a Home card: land on that trip and open it, rather
        // than dropping the person on the first card to hunt for it.
        const wanted = focusDealId ? data.deals.findIndex((deal) => deal.id === focusDealId) : -1;
        setIndex(wanted >= 0 ? wanted : 0);
        if (wanted >= 0) setExpanded(data.deals[wanted]);
      })
      .catch((err: Error) => setError(err.message));
  }, [focusDealId]);

  async function refresh() {
    setBusy(true);
    setError("");
    try {
      setState(sorted(await refreshTravelDeals()));
      setIndex(0);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not refresh trip ideas.");
    } finally {
      setBusy(false);
    }
  }

  const deals = state?.deals ?? [];
  const current = deals[index];
  const step = (direction: number) => setIndex((index + direction + deals.length) % deals.length);
  const arrow = "absolute top-1/2 z-20 grid h-20 w-16 -translate-y-1/2 place-items-center rounded-2xl bg-amb-sheet text-amb-ink active:scale-95";

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4">
      {error && <p role="alert" className="shrink-0 text-xl font-semibold text-rose-700 dark:text-rose-300">{error}</p>}
      {!current && !error && <p className="rounded-[28px] border border-amb-border bg-amb-card p-8 text-2xl text-amb-ink">{busy ? "Planning fresh trips..." : state?.reason ?? "Loading trip ideas..."}</p>}

      {current && (
        <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)] gap-5">
          <div className="flex min-h-0 flex-col gap-4">
            <div className="relative flex min-h-[580px] flex-1">
              <DealCarousel deals={deals} index={index} onIndex={setIndex} onOpen={setExpanded} loop accentOf={dealAccent}>
                {(deal) => (
                  <div className="relative flex h-full w-full flex-col justify-end p-7">
                    <p className="font-display text-6xl leading-none">{shortPlace(deal.destination)}</p>
                    <p className="mt-3 text-2xl font-semibold leading-snug">{deal.headline}</p>
                  </div>
                )}
              </DealCarousel>
              {deals.length > 1 && (
                <>
                  <button onClick={() => step(-1)} aria-label="Previous trip" className={`${arrow} left-0`}><ChevronLeft className="h-9 w-9" /></button>
                  <button onClick={() => step(1)} aria-label="Next trip" className={`${arrow} right-0`}><ChevronRight className="h-9 w-9" /></button>
                </>
              )}
            </div>

            <section className="shrink-0">
              <div className="flex min-h-12 items-center justify-between gap-4">
                <h2 className="text-2xl font-bold text-amb-ink">Cheapest first</h2>
                <div className="flex items-center gap-4">
                  {state?.generatedFor && <p className="text-xl text-amb-muted">New {writtenOn(state.generatedFor)}</p>}
                  {state?.canRefresh && (
                    <button onClick={() => void refresh()} disabled={busy} aria-label="Refresh trip ideas" className="grid h-12 w-14 place-items-center rounded-2xl bg-amb-card text-amb-ink disabled:opacity-40">
                      <RefreshCw className={`h-6 w-6 ${busy ? "motion-safe:animate-spin" : ""}`} />
                    </button>
                  )}
                </div>
              </div>
              <div className="mt-2 grid grid-cols-3 gap-3">
                {deals.slice(0, 6).map((deal, position) => (
                  <button
                    key={deal.id}
                    onClick={() => setIndex(position)}
                    aria-pressed={position === index}
                    className={`flex h-[132px] overflow-hidden rounded-[22px] border-4 bg-amb-card text-left active:scale-[0.98] ${position === index ? "border-amb-accent" : "border-transparent"}`}
                  >
                    <span className={`relative w-28 shrink-0 bg-gradient-to-br ${dealAccent(deal.accent).card}`}>
                      {deal.imageUrl && <img src={deal.imageUrl} alt="" decoding="async" className="absolute inset-0 h-full w-full object-cover" onError={(event) => { event.currentTarget.style.display = "none"; }} />}
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col justify-center px-4">
                      <span className="text-3xl font-bold leading-none tabular-nums text-amb-ink">{deal.estCost}</span>
                      <span className="mt-2 line-clamp-2 text-xl font-semibold leading-tight text-amb-ink">{shortPlace(deal.destination)}</span>
                    </span>
                  </button>
                ))}
              </div>
            </section>
          </div>

          <TripAtAGlance deal={current} onOpen={() => setExpanded(current)} />
        </div>
      )}

      {expanded && <TripIdeaDetail deal={expanded} onClose={() => setExpanded(null)} />}
    </div>
  );
}

/** The trip in front: its price, three facts, where the money goes and the best few things to do. */
function TripAtAGlance({ deal, onOpen }: { deal: TravelDeal; onOpen: () => void }) {
  const bars = budgetBars(deal.detail.budgetBreakdown);
  const travel = deal.detail.travel;
  const length = shortLength(deal.tripLength);
  return (
    <section aria-live="polite" className="flex min-h-0 flex-col overflow-hidden rounded-[28px] border border-amb-border bg-amb-card p-7">
      <h2 className="text-3xl font-bold leading-tight text-amb-ink">{deal.destination}</h2>
      {deal.estCost && (
        <p className="mt-4 flex items-baseline gap-3">
          <span className="font-display text-8xl leading-none tabular-nums text-amb-ink">{deal.estCost}</span>
          <span className="text-2xl text-amb-muted">for four, estimated</span>
        </p>
      )}
      <div className="mt-5 flex flex-wrap gap-x-7 gap-y-3">
        {travel && <Fact icon={/^drive/i.test(travel) ? Car : Plane} text={travel} />}
        {length && <Fact icon={Clock3} text={length} />}
        {deal.bestMonths && <Fact icon={CalendarDays} text={deal.bestMonths} />}
      </div>

      <div className="mt-6 min-h-0 flex-1 space-y-6 overflow-y-auto">
        {bars && (
          <div>
            <h3 className="text-2xl font-bold text-amb-ink">Where the money goes</h3>
            <div className="mt-3 space-y-3">
              {bars.slice(0, 5).map((bar) => (
                <div key={bar.label} className="grid grid-cols-[minmax(0,14rem)_1fr_5.5rem] items-center gap-4 text-xl text-amb-ink">
                  <span className="truncate">{bar.label}</span>
                  <span className="h-5" aria-hidden><span className="block h-full rounded-r-[4px] bg-amb-accent" style={{ width: `${Math.max(2, bar.share * 100)}%` }} /></span>
                  <span className="text-right font-bold tabular-nums">{bar.amount}</span>
                </div>
              ))}
            </div>
          </div>
        )}
        {deal.detail.highlights.length > 0 && (
          <div>
            <h3 className="text-2xl font-bold text-amb-ink">Worth doing</h3>
            <ul className="mt-3 space-y-3 text-2xl leading-snug text-amb-ink">
              {deal.detail.highlights.slice(0, 5).map((item) => (
                <li key={item} className="flex gap-4"><Check className="mt-0.5 h-7 w-7 shrink-0 text-amb-accent" aria-hidden /><span className="line-clamp-2">{item}</span></li>
              ))}
            </ul>
          </div>
        )}
      </div>

      <button onClick={onOpen} className="touch-button mt-6 w-full shrink-0 bg-amb-accent text-2xl text-amb-accent-ink">See the full plan</button>
    </section>
  );
}

function Fact({ icon: Icon, text }: { icon: LucideIcon; text: string }) {
  return <span className="flex items-center gap-3 text-2xl font-semibold text-amb-ink"><Icon className="h-7 w-7 shrink-0 text-amb-accent" aria-hidden />{text}</span>;
}
