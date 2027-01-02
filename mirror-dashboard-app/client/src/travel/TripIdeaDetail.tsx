import { useState } from "react";
import { Plane, X } from "lucide-react";
import type { TravelDeal } from "@mirror-dashboard/shared";
import { dealAccent } from "./dealAccent";
import { TripPlanner } from "./TripPlanner";

/** Everything about one idea: the plan day by day, where to stay and the full budget. */
export function TripIdeaDetail({ deal, onClose }: { deal: TravelDeal; onClose: () => void }) {
  const accent = dealAccent(deal.accent);
  const [planning, setPlanning] = useState(false);
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/50 p-6">
      <div className="flex max-h-full w-full max-w-5xl flex-col overflow-hidden rounded-[28px] bg-amb-sheet">
        <div className={`relative flex shrink-0 items-start justify-between overflow-hidden bg-gradient-to-br p-7 text-white ${accent.card}`}>
          {deal.imageUrl && (
            <>
              <img
                src={deal.imageUrl}
                alt=""
                decoding="async"
                className="absolute inset-0 h-full w-full object-cover"
                onError={(event) => { event.currentTarget.style.display = "none"; }}
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/50 to-black/25" />
            </>
          )}
          <div className="relative">
            <span className="text-5xl leading-none">{deal.emoji}</span>
            <p className="mt-3 text-4xl font-black">{deal.destination}</p>
            <p className="text-xl font-semibold text-white/80">{deal.country}</p>
            <p className="mt-2 text-2xl font-bold">{deal.headline}</p>
          </div>
          <div className="relative flex shrink-0 items-center gap-3">
            <button onClick={() => setPlanning(true)} className="touch-button bg-white px-6 text-slate-900">
              <Plane className="h-7 w-7" />
              Plan this trip
            </button>
            <button onClick={onClose} className="touch-button w-20 bg-white/25 text-white" aria-label="Close trip details">
              <X className="h-8 w-8" />
            </button>
          </div>
        </div>

        <div className="min-h-0 flex-1 space-y-6 overflow-y-auto p-7 text-amb-ink">
          <p className="text-2xl leading-relaxed">{deal.detail.overview || deal.hook}</p>

          <div className="flex flex-wrap gap-3 text-lg font-bold">
            {deal.tripLength && <span className={`rounded-full px-5 py-2 ${accent.chip}`}>{deal.tripLength}</span>}
            {deal.estCost && <span className={`rounded-full px-5 py-2 ${accent.chip}`}>{deal.estCost}</span>}
            {deal.bestMonths && <span className={`rounded-full px-5 py-2 ${accent.chip}`}>Best {deal.bestMonths}</span>}
          </div>

          {deal.detail.highlights.length > 0 && (
            <section>
              <h3 className="text-2xl font-bold">Worth doing</h3>
              <ul className="mt-3 space-y-2 text-xl leading-relaxed">
                {deal.detail.highlights.map((item, i) => (
                  <li key={i} className="flex gap-3"><span className="text-sky-600 dark:text-sky-400">•</span>{item}</li>
                ))}
              </ul>
            </section>
          )}

          {deal.detail.itinerary.length > 0 && (
            <section>
              <h3 className="text-2xl font-bold">Rough plan</h3>
              <div className="mt-3 space-y-3">
                {deal.detail.itinerary.map((entry, i) => (
                  <div key={i} className="rounded-2xl bg-amb-well p-5">
                    <p className="text-xl font-bold">{entry.day}</p>
                    <p className="mt-1 text-xl leading-relaxed">{entry.plan}</p>
                  </div>
                ))}
              </div>
            </section>
          )}

          <div className="grid gap-4 md:grid-cols-2">
            {deal.detail.stay && (
              <section className="rounded-2xl bg-amb-well p-5">
                <h3 className="text-xl font-bold">Where to stay</h3>
                <p className="mt-2 text-xl leading-relaxed">{deal.detail.stay}</p>
              </section>
            )}
            {deal.detail.gettingThere && (
              <section className="rounded-2xl bg-amb-well p-5">
                <h3 className="text-xl font-bold">Getting there</h3>
                <p className="mt-2 text-xl leading-relaxed">{deal.detail.gettingThere}</p>
              </section>
            )}
          </div>

          {deal.detail.familyTip && (
            <section className="rounded-2xl bg-amber-100 p-5 text-amber-900 dark:bg-amber-500/15 dark:text-amber-200">
              <h3 className="text-xl font-bold">With the kids</h3>
              <p className="mt-2 text-xl leading-relaxed">{deal.detail.familyTip}</p>
            </section>
          )}

          {deal.detail.budgetBreakdown.length > 0 && (
            <section>
              <h3 className="text-2xl font-bold">Rough budget</h3>
              <div className="mt-3 space-y-2">
                {deal.detail.budgetBreakdown.map((row, i) => (
                  <div key={i} className="flex items-center justify-between border-b border-mirror-line pb-2 text-xl">
                    <span>{row.label}</span>
                    <span className="font-bold">{row.amount}</span>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      </div>
      {planning && <TripPlanner deal={deal} onClose={() => setPlanning(false)} />}
    </div>
  );
}
