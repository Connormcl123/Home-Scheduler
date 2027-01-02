import { useEffect, useState } from "react";
import { CalendarCheck, CalendarPlus, ChefHat, Landmark, Newspaper, PartyPopper, Plane, Play, ShoppingBasket, StickyNote } from "lucide-react";
import type { DashboardSummary, GroceryItem, MealPlanEntry, NewsArticle, Note, TravelDeal, WeekendPlan } from "@mirror-dashboard/shared";
import { addWeekendPlanToCalendar, fetchGroceryItems, fetchMealPlan, fetchNotes, fetchTravelDeals, fetchWeekendPlan } from "../api";
import { safeStorageGet, safeStorageSet } from "../storage";
import { twemojiUrl } from "../grocery/quickAdd";
import { WeekendShow } from "./WeekendShow";
import { showDue, showKey, whenLabel } from "./weekendText";
import { dateKey } from "../packages/packageText";
import { budgetLine, dollars, freshDeals, moneyPace } from "./homeText";
import { DayRail } from "./DayRail";
import { Rise } from "./Rise";
import { SectionHead } from "./SectionHead";
import { TaskList } from "./TaskList";
import { Thumb } from "./Thumb";
import { TikTokSheets, TikTokStrip, useTikTok } from "./TikTok";
import { useFeed } from "./useFeed";
import { CarouselControls, DealCarousel, useCarouselIndex } from "../travel/DealCarousel";
import { dealAccent } from "../travel/dealAccent";

export type HomeTarget = "calendar" | "tasks" | "grocery" | "recipes" | "notes" | "finance" | "travel";

/**
 * Home below the clock: every tab drawn in its own form rather than a grid of
 * matching cards. The day rail is the one bold surface; everything else sits
 * straight on the sky. Text is 20px at the smallest, to read from the kitchen.
 */
export function HomeBoard({
  dashboard,
  ready,
  now,
  onNavigate,
  onOpenNews,
  onOpenDeal,
  asleep = false,
  holdShow = false
}: {
  dashboard: DashboardSummary;
  /** False until the first real or saved summary: the lists say they are loading rather than empty. */
  ready: boolean;
  now: Date;
  onNavigate: (target: HomeTarget, dealId?: number) => void;
  onOpenNews: (article: NewsArticle) => void;
  onOpenDeal: (deal: TravelDeal) => void;
  /** The screen is switched off: the weekend show waits for it to wake. */
  asleep?: boolean;
  /** Something else is on screen (the morning story): the weekend show waits its turn. */
  holdShow?: boolean;
}) {
  // The summary covers calendar, tasks, money and news; the rest refresh here.
  // The grocery list also changes from the phone, so it refreshes every minute.
  const meals = useFeed(fetchMealPlan, 300_000);
  const grocery = useFeed(() => fetchGroceryItems(true), 60_000);
  const deals = freshDeals(useFeed(fetchTravelDeals, 300_000).data?.deals ?? [], now);
  const tiktok = useTikTok();
  const [note, setNote] = useState<Note | null>(null);
  useEffect(() => {
    const load = () => fetchNotes().then((notes) => setNote(dashboard.todayNote ?? latest(notes))).catch(() => undefined);
    load();
    const timer = window.setInterval(load, 300_000);
    return () => window.clearInterval(timer);
  }, [dashboard.todayNote]);
  const hasTikTok = tiktok.clips.length > 0 || tiktok.ideas.length > 0;
  const weekendFeed = useFeed(fetchWeekendPlan, 300_000);
  const weekend = weekendFeed.data;
  const [showing, setShowing] = useState(false);

  // Mondays, Wednesdays and Fridays the weekend idea plays by itself, once a day, while the screen is on.
  useEffect(() => {
    if (!weekend || showing || asleep || holdShow) return;
    if (!showDue(weekend, now, safeStorageGet("mirror-dashboard-weekend-shown"))) return;
    safeStorageSet("mirror-dashboard-weekend-shown", showKey(weekend, now));
    setShowing(true);
  }, [weekend, now, showing, asleep, holdShow]);

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4">
      <Rise step={3} className="shrink-0">
        <DayRail events={dashboard.calendar} ready={ready} now={now} onOpen={() => onNavigate("calendar")} />
      </Rise>

      <div className="grid min-h-0 flex-1 grid-cols-3 gap-x-14">
        <Rise step={4} className="flex min-h-0 min-w-0 flex-col gap-5">
          <TaskList tasks={dashboard.tasks} ready={ready} now={now} onOpen={() => onNavigate("tasks")} />
          {note && <NoteQuote note={note} onOpen={() => onNavigate("notes")} />}
        </Rise>
        <Rise step={5} className="flex min-h-0 min-w-0 flex-col gap-4">
          <Dinner meals={meals.data} failed={meals.failed} now={now} onOpen={() => onNavigate("recipes")} />
          <Grocery items={grocery.data} failed={grocery.failed} onOpen={() => onNavigate("grocery")} />
        </Rise>
        <Rise step={6} className="flex min-h-0 min-w-0 flex-col gap-4">
          <Budget dashboard={dashboard} ready={ready} now={now} onOpen={() => onNavigate("finance")} />
          {weekend && <WeekendCard plan={weekend} now={now} onWatch={() => setShowing(true)} onChanged={weekendFeed.setData} />}
          {dashboard.news.length > 0 && <Headlines articles={dashboard.news} onOpen={onOpenNews} />}
        </Rise>
      </div>

      {/* One band only: the columns above have no room for a second. */}
      {(deals.length > 0 || hasTikTok) && (
        <Rise step={7} className="shrink-0">
          <div className={deals.length ? "flex gap-10" : ""}>
            {deals.length > 0 && <TripBand deals={deals} onOpen={onOpenDeal} onAll={() => onNavigate("travel")} />}
            {hasTikTok && <TikTokStrip tiktok={tiktok} now={now} stacked={deals.length > 0} />}
          </div>
        </Rise>
      )}
      <TikTokSheets tiktok={tiktok} now={now} />
      {showing && weekend && <WeekendShow plan={weekend} now={now} onClose={() => setShowing(false)} onChanged={weekendFeed.setData} />}
    </div>
  );
}

/**
 * This weekend's idea under the budget: a tap plays the show again, and the
 * calendar button puts it on the wall's calendar without opening anything.
 */
function WeekendCard({ plan, now, onWatch, onChanged }: { plan: WeekendPlan; now: Date; onWatch: () => void; onChanged: (plan: WeekendPlan) => void }) {
  const [adding, setAdding] = useState(false);
  async function add() {
    setAdding(true);
    try {
      onChanged(await addWeekendPlanToCalendar(plan.id));
    } catch {
      // The button stays, so another tap tries again.
    } finally {
      setAdding(false);
    }
  }
  return (
    <section aria-label="Weekend idea" className="shrink-0">
      <SectionHead icon={PartyPopper} title={plan.kind === "date" ? "Date idea" : "This weekend"} onOpen={onWatch} />
      <div className="flex min-w-0 items-center gap-4">
        <button type="button" onClick={onWatch} className="relative h-[76px] w-[76px] shrink-0 overflow-hidden rounded-2xl bg-amb-well active:scale-95" aria-label="Watch the weekend idea">
          {plan.posterUrl ? <Thumb src={plan.posterUrl} className="h-full w-full" /> : <img src={twemojiUrl(plan.emoji)} alt="" className="absolute inset-3 h-[52px] w-[52px]" />}
          <span className="absolute bottom-1 right-1 flex h-7 w-7 items-center justify-center rounded-full bg-amb-accent text-amb-accent-ink">
            <Play className="h-4 w-4" fill="currentColor" />
          </span>
        </button>
        <button type="button" onClick={onWatch} className="min-w-0 flex-1 text-left active:opacity-60">
          <span className="line-clamp-1 font-display text-[29px] leading-tight text-amb-ink">{plan.title}</span>
          <span className="block truncate text-xl leading-6 text-amb-muted">{whenLabel(plan, now)}</span>
        </button>
        {plan.calendarEventId ? (
          <span className="flex shrink-0 items-center gap-1.5 text-xl font-semibold text-amb-muted"><CalendarCheck className="h-6 w-6" /> Added</span>
        ) : (
          <button type="button" disabled={adding} onClick={() => void add()} aria-label="Add to our calendar"
            className="flex h-14 shrink-0 items-center gap-2 rounded-full border border-amb-border bg-amb-card px-4 text-xl font-semibold text-amb-ink active:scale-95 disabled:opacity-60">
            <CalendarPlus className="h-6 w-6" /> {adding ? "Adding" : "Add"}
          </button>
        )}
      </div>
    </section>
  );
}

/** The trip ideas, on the same rail the Travel tab uses, so a tap opens the same trip. */
function TripBand({
  deals,
  onOpen,
  onAll
}: {
  deals: TravelDeal[];
  onOpen: (deal: TravelDeal) => void;
  onAll: () => void;
}) {
  // Kept here rather than on the board: moving the rail must not re-render the
  // clock, the day or the money beside it.
  const [index, onIndex] = useCarouselIndex();
  return (
    <div className="flex h-[140px] min-w-0 flex-1 items-stretch gap-6">
      <div className="flex w-[270px] shrink-0 flex-col justify-center gap-2">
        <SectionHead icon={Plane} title="Trip ideas" onOpen={onAll} />
        <CarouselControls deals={deals} index={index} onIndex={onIndex} size="home" />
      </div>
      <DealCarousel deals={deals} index={index} onIndex={onIndex} onOpen={onOpen} size="home" accentOf={dealAccent}>
        {(deal, centred) => (
          // The card is 136px: a title, two lines and the chips only fit this tightly.
          <div className="relative flex h-full flex-col justify-between px-5 py-2">
            <div className="min-w-0">
              <p className="flex items-baseline gap-2.5">
                <span className="text-2xl leading-none">{deal.emoji}</span>
                <span className="truncate font-display text-[30px] leading-[1.15]">{deal.destination}</span>
              </p>
              <p className="line-clamp-2 text-xl font-semibold leading-6 text-white">{centred ? deal.headline : deal.country}</p>
            </div>
            <div className="flex min-w-0 gap-2 text-xl font-bold leading-6">
              {deal.estCost && <span className="shrink-0 rounded-full bg-white/25 px-3.5 py-0.5">{deal.estCost}</span>}
              {deal.bestMonths && <span className="truncate rounded-full bg-white/25 px-3.5 py-0.5">{deal.bestMonths}</span>}
            </div>
          </div>
        )}
      </DealCarousel>
    </div>
  );
}

/** As many stories as fit whole: any that would be cut off wrap out of sight instead. */
function Headlines({ articles, onOpen }: { articles: NewsArticle[]; onOpen: (article: NewsArticle) => void }) {
  return (
    <section aria-label="Headlines" className="flex min-h-0 flex-1 flex-col gap-1">
      <h2 className="flex min-h-9 shrink-0 items-center gap-2.5 text-xl font-semibold text-amb-muted"><Newspaper className="h-5 w-5" />Headlines</h2>
      <div className="flex min-h-0 flex-1 flex-col flex-wrap content-start gap-x-10 gap-y-3 overflow-hidden">
        {articles.slice(0, 4).map((article) => (
          <button key={article.id} type="button" onClick={() => onOpen(article)} className="flex w-full items-center gap-4 text-left active:opacity-60">
            {article.imageUrl && <Thumb src={article.imageUrl} className="h-[72px] w-[96px] rounded-xl" />}
            <span className="min-w-0">
              <span className="line-clamp-2 text-xl font-semibold leading-6 text-amb-ink">{article.title}</span>
              <span className="block truncate text-xl leading-6 text-amb-muted">{article.source}</span>
            </span>
          </button>
        ))}
      </div>
    </section>
  );
}

function latest(notes: Note[]): Note | null {
  return notes.reduce<Note | null>((best, note) => (!best || note.updatedAt > best.updatedAt ? note : best), null);
}

/** The latest note, set like something left on the counter. */
function NoteQuote({ note, onOpen }: { note: Note; onOpen: () => void }) {
  const left = new Date(`${note.date}T12:00:00`).toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric" });
  return (
    <section aria-label="Notes" className="shrink-0">
      <SectionHead icon={StickyNote} title="Notes" aside={`Left ${left}`} onOpen={onOpen} />
      <button type="button" onClick={onOpen} className="block w-full text-left active:opacity-60">
        <span className="line-clamp-2 font-display text-[30px] italic leading-[1.2] text-amb-ink">{note.body}</span>
      </button>
    </section>
  );
}

/** Tonight's dinner, then the week's dinners as seven nights that fill in when planned. */
function Dinner({ meals, failed, now, onOpen }: { meals: MealPlanEntry[] | null; failed: boolean; now: Date; onOpen: () => void }) {
  const todayKey = dateKey(now);
  const dinners = (meals ?? []).filter((meal) => meal.slot === "dinner" && meal.date >= todayKey).sort((a, b) => a.date.localeCompare(b.date)).slice(0, 7);
  const tonight = dinners.find((meal) => meal.date === todayKey);
  const recipe = tonight?.recipe;
  const planned = recipe?.title ?? tonight?.note;
  const openNights = dinners.filter((meal) => !meal.recipe && !meal.note).length;
  const facts = [recipe?.totalMinutes ? `${recipe.totalMinutes} min` : null, recipe?.servings ? `serves ${recipe.servings}` : null].filter(Boolean).join(", ");
  const title = meals ? planned ?? "Not planned yet" : failed ? "Couldn’t load dinner" : "Loading dinner…";
  const detail = meals ? (planned ? facts : "Tap to pick dinner") : failed ? "It tries again every few minutes." : "";

  return (
    <section aria-label="Dinner tonight" className="shrink-0">
      <SectionHead icon={ChefHat} title="Dinner tonight" aside={openNights ? `${openNights === 1 ? "1 night" : `${openNights} nights`} to plan` : undefined} onOpen={onOpen} />
      <button type="button" onClick={onOpen} className="flex w-full flex-col gap-3 text-left active:opacity-60">
        <span className="flex min-w-0 items-center gap-5">
          {recipe?.imageUrl && <Thumb src={recipe.imageUrl} className="h-24 w-24 rounded-2xl" />}
          <span className="min-w-0">
            <span className="line-clamp-2 font-display text-[38px] leading-[1.05] text-amb-ink">{title}</span>
            {detail && <span className="mt-1 block text-xl text-amb-muted">{detail}</span>}
          </span>
        </span>
        {dinners.length > 0 && (
          <span className="flex gap-2">
            {dinners.map((meal) => (
              <span key={meal.date} className="flex flex-1 flex-col items-center gap-1">
                <span className={`text-xl leading-6 ${meal.date === todayKey ? "font-bold text-amb-ink" : "text-amb-muted"}`}>
                  {new Date(`${meal.date}T12:00:00`).toLocaleDateString("en-US", { weekday: "short" })}
                </span>
                <span className={`h-3 w-full rounded-full ${meal.recipe || meal.note ? "bg-amb-accent" : "border-2 border-amb-muted"}`}>
                  <span className="sr-only">{meal.recipe || meal.note ? "planned" : "not planned"}</span>
                </span>
              </span>
            ))}
          </span>
        )}
      </button>
    </section>
  );
}

/**
 * The whole list, out first, two columns in a panel that fills the rest of the
 * column and drags to scroll. Only the heading opens the Grocery tab, so a
 * scroll never lands on another page. Quantities stay on the Grocery tab.
 */
function Grocery({ items, failed, onOpen }: { items: GroceryItem[] | null; failed: boolean; onOpen: () => void }) {
  const needed = (items ?? []).filter((item) => !item.purchased);
  const out = needed.filter((item) => item.status === "out");
  const ordered = [...out, ...needed.filter((item) => item.status !== "out")];
  return (
    <section aria-label="Grocery" className="flex min-h-0 flex-1 flex-col gap-1">
      <SectionHead icon={ShoppingBasket} title="Grocery" onOpen={onOpen}
        aside={needed.length > 0 ? <><span className="text-2xl font-semibold text-amb-ink">{needed.length} to buy</span>{out.length > 0 && `, ${out.length} out`}</> : undefined} />
      {!needed.length ? (
        <p className="text-xl text-amb-muted">{items ? "The list is empty." : failed ? "Couldn’t load the list. It tries again every minute." : "Loading the list…"}</p>
      ) : (
        <ul className="grid min-h-0 flex-1 auto-rows-min grid-cols-2 gap-x-6 overflow-y-auto rounded-3xl border border-amb-border bg-amb-card px-5 py-3">
          {ordered.map((item) => (
            <li key={item.id} className="flex min-w-0 items-center gap-3 border-b border-amb-border py-2.5">
              <span className={`h-3 w-3 shrink-0 rounded-full ${item.status === "out" ? "bg-rose-500" : "bg-amber-400"}`} />
              <span className={`truncate text-xl text-amb-ink ${item.status === "out" ? "font-semibold" : ""}`}>
                {item.name.charAt(0).toUpperCase() + item.name.slice(1)}
                <span className="sr-only">, {item.status}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

const OVER = "text-rose-800 dark:text-rose-200";

/**
 * The month's spending against its budget, with a tick where an even month
 * would be today. Balances and cash flow stay on the Finance tab: this screen
 * faces the whole kitchen.
 */
function Budget({ dashboard, ready, now, onOpen }: { dashboard: DashboardSummary; ready: boolean; now: Date; onOpen: () => void }) {
  const { budgetSpent: spent, budgetLimit: limit, budgets: all } = dashboard.finance.personal;
  const pace = moneyPace(spent, limit, now);
  const line = budgetLine(spent, limit, now);
  // The categories furthest through their budget.
  const budgets = [...all].filter((budget) => budget.limitAmount > 0).sort((a, b) => b.spentAmount / b.limitAmount - a.spentAmount / a.limitAmount).slice(0, 3);

  return (
    <section aria-label="Finance" className="shrink-0">
      <SectionHead icon={Landmark} title="Finance" onOpen={onOpen} />
      <button type="button" onClick={onOpen} className="flex w-full flex-col gap-2 text-left active:opacity-60">
        {limit > 0 ? (
          <>
            <span className="flex items-baseline gap-3">
              <span className="font-display text-[38px] leading-none text-amb-ink">{dollars(spent)}</span>
              <span className="text-xl text-amb-muted">spent in {now.toLocaleDateString("en-US", { month: "long" })}</span>
            </span>
            <span className="relative mb-7 mt-1 block h-3 rounded-full bg-amb-well">
              <span className={`absolute inset-y-0 left-0 rounded-full ${line.over ? "bg-rose-500" : pace.over ? "bg-amber-500" : "bg-amb-accent"}`} style={{ width: `${pace.spentPercent}%` }} />
              <span className="absolute -bottom-1.5 -top-1.5 w-0.5 -translate-x-1/2 bg-amb-ink" style={{ left: `${pace.expectedPercent}%` }} />
              {/* Shifted by its own share, so the word never leaves the bar at either end of the month. */}
              <span className="absolute top-4 text-xl leading-6 text-amb-muted" style={{ left: `${pace.expectedPercent}%`, transform: `translateX(-${pace.expectedPercent}%)` }}>today</span>
            </span>
            <span className={`text-xl ${line.over ? `font-semibold ${OVER}` : "text-amb-muted"}`}>{line.text}</span>
          </>
        ) : (
          <span className="text-xl text-amb-muted">{ready ? "No budget set. Tap to make one." : "Loading the budget…"}</span>
        )}
        {budgets.map((budget) => {
          const over = budget.spentAmount > budget.limitAmount;
          return (
            <span key={budget.id} className="grid grid-cols-[minmax(0,170px)_1fr_auto] items-center gap-4 text-xl leading-7">
              <span className="truncate font-semibold text-amb-ink">{budget.category}</span>
              <span className="relative h-2.5 rounded-full bg-amb-well">
                <span className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${Math.min(100, (budget.spentAmount / budget.limitAmount) * 100)}%`, background: budget.color }} />
              </span>
              <span className={`min-w-[140px] text-right ${over ? `font-semibold ${OVER}` : "text-amb-muted"}`}>
                {over ? `${dollars(budget.spentAmount - budget.limitAmount)} over` : `${dollars(budget.spentAmount)} of ${dollars(budget.limitAmount)}`}
              </span>
            </span>
          );
        })}
      </button>
    </section>
  );
}
