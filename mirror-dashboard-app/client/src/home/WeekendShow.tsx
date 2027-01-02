import { type CSSProperties, useEffect, useState } from "react";
import { CalendarCheck, CalendarPlus, X } from "lucide-react";
import type { WeekendPlan } from "@mirror-dashboard/shared";
import { addWeekendPlanToCalendar } from "../api";
import { twemojiUrl } from "../grocery/quickAdd";
import { SlideQr } from "../SlideQr";
import { confettiFor, greetingLine, teaserLine, whenLabel } from "./weekendText";

type Slide = "hello" | "reveal" | "plan" | "calendar";
const SLIDES: Slide[] = ["hello", "reveal", "plan", "calendar"];
/** How long each slide holds before the next; the last one closes the show. */
const SLIDE_MS: Record<Slide, number> = { hello: 5000, reveal: 7500, plan: 8500, calendar: 16000 };

const BACKGROUND: Record<Slide, string> = {
  hello: "linear-gradient(135deg, oklch(0.78 0.15 40), oklch(0.85 0.13 70) 55%, oklch(0.9 0.12 95))",
  reveal: "linear-gradient(160deg, oklch(0.72 0.11 220), oklch(0.83 0.09 200) 50%, oklch(0.9 0.08 90))",
  plan: "linear-gradient(140deg, oklch(0.45 0.09 260), oklch(0.6 0.12 300) 60%, oklch(0.72 0.13 350))",
  calendar: "linear-gradient(150deg, oklch(0.55 0.12 160), oklch(0.7 0.12 140) 55%, oklch(0.86 0.12 105))"
};

/** Emoji drawn from Twemoji: the Pi's Chromium has no colour emoji font. */
function Emoji({ emoji, className, style }: { emoji: string; className?: string; style?: CSSProperties }) {
  const [failed, setFailed] = useState(false);
  if (failed) return <span className={className} style={style}>{emoji}</span>;
  return <img src={twemojiUrl(emoji)} alt="" className={className} style={style} onError={() => setFailed(true)} />;
}

/**
 * The weekend idea as a short, cheerful presentation: a hello, the idea (with
 * the routine's clip when there is one), the plan, then the calendar. A tap
 * moves on; the last slide waits for the calendar button or closes itself.
 */
export function WeekendShow({ plan, now, onClose, onChanged }: { plan: WeekendPlan; now: Date; onClose: () => void; onChanged: (plan: WeekendPlan) => void }) {
  const [index, setIndex] = useState(0);
  const [adding, setAdding] = useState(false);
  const [failed, setFailed] = useState(false);
  const slide = SLIDES[index];

  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (index >= SLIDES.length - 1) onClose();
      else setIndex(index + 1);
    }, SLIDE_MS[slide]);
    return () => window.clearTimeout(timer);
  }, [index, slide, onClose]);

  const next = () => (index >= SLIDES.length - 1 ? onClose() : setIndex(index + 1));

  async function addToCalendar() {
    setAdding(true);
    setFailed(false);
    try {
      onChanged(await addWeekendPlanToCalendar(plan.id));
    } catch {
      setFailed(true);
    } finally {
      setAdding(false);
    }
  }

  const confetti = confettiFor(plan);
  const when = whenLabel(plan, now);

  return (
    <div className="fixed inset-0 z-50 flex flex-col overflow-hidden text-white" style={{ background: BACKGROUND[slide] }} onClick={next}>
      {slide === "reveal" && plan.videoUrl && (
        <>
          <video src={plan.videoUrl} poster={plan.posterUrl ?? undefined} autoPlay muted loop playsInline className="absolute inset-0 h-full w-full object-cover" />
          <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/35 to-black/10" />
        </>
      )}

      <div className="relative flex shrink-0 gap-2 p-6">
        {SLIDES.map((name, position) => (
          <div key={name} className="h-2 flex-1 overflow-hidden rounded-full bg-white/30">
            <div
              key={`${name}-${index}`}
              className={`h-full rounded-full bg-white ${position === index ? "weekend-progress" : ""}`}
              style={{ width: position < index ? "100%" : position === index ? undefined : "0%", animationDuration: `${SLIDE_MS[name]}ms` }}
            />
          </div>
        ))}
        <button type="button" aria-label="Close" onClick={(event) => { event.stopPropagation(); onClose(); }}
          className="-mt-2 ml-4 flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-white/20 active:scale-90">
          <X className="h-7 w-7" />
        </button>
      </div>

      {slide === "hello" && (
        <div key="hello" className="relative flex min-h-0 flex-1 flex-col items-center justify-center gap-6 pb-24 text-center">
          {/* A few things drift up the screen; transforms only, so the Pi keeps up. */}
          {confetti.concat(confetti).map((emoji, position) => (
            <Emoji key={position} emoji={emoji} className="weekend-float absolute bottom-0 h-16 w-16"
              style={{ left: `${6 + ((position * 37) % 88)}%`, animationDelay: `${(position % 5) * 0.45}s`, animationDuration: `${4.2 + (position % 3) * 0.8}s` }} />
          ))}
          <Emoji emoji={plan.emoji} className="weekend-bounce h-44 w-44" />
          <p className="story-rise font-display text-[112px] leading-none drop-shadow-sm">{greetingLine(now)}</p>
          <p className="story-rise text-[40px] font-semibold text-white/95" style={{ animationDelay: "250ms" }}>{teaserLine(plan, now)}</p>
        </div>
      )}

      {slide === "reveal" && (
        <div key="reveal" className="relative flex min-h-0 flex-1 items-end gap-14 px-20 pb-24">
          {!plan.videoUrl && (
            <div className="absolute right-24 top-1/2 flex h-[420px] w-[420px] -translate-y-1/2 items-center justify-center">
              <div className="weekend-spin absolute inset-0 rounded-full" style={{ background: "repeating-conic-gradient(oklch(1 0 0 / 0.28) 0deg 10deg, transparent 10deg 30deg)" }} />
              <div className="absolute inset-16 rounded-full" style={{ background: "oklch(0.95 0.12 90)" }} />
              <Emoji emoji={plan.emoji} className="weekend-bounce relative h-56 w-56" />
            </div>
          )}
          <div className="flex max-w-[1100px] flex-col gap-4">
            <p className="story-rise text-[34px] font-semibold text-white/90">{plan.kind === "date" ? "Date idea" : "Family outing"}</p>
            <p className="story-rise font-display text-[104px] leading-[0.95] drop-shadow" style={{ animationDelay: "120ms" }}>{plan.title}</p>
            <p className="story-rise text-[36px] font-semibold" style={{ animationDelay: "260ms" }}>{when}</p>
            <p className="story-rise text-[30px] text-white/90" style={{ animationDelay: "360ms" }}>{plan.place}</p>
          </div>
        </div>
      )}

      {slide === "plan" && (
        <div key="plan" className="relative flex min-h-0 flex-1 gap-16 px-20 pb-20">
          <div className="flex min-w-0 flex-1 flex-col justify-center gap-7">
            <p className="story-rise font-display text-[72px] leading-none">The plan</p>
            {plan.pitch && <p className="story-rise max-w-[1000px] text-[34px] font-semibold leading-snug text-white/95" style={{ animationDelay: "120ms" }}>{plan.pitch}</p>}
            <ol className="flex flex-col gap-4">
              {plan.steps.map((step, position) => (
                <li key={position} className="story-rise flex items-center gap-5" style={{ animationDelay: `${300 + position * 260}ms` }}>
                  <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-white text-[28px] font-bold" style={{ color: "oklch(0.45 0.09 260)" }}>{position + 1}</span>
                  <span className="text-[32px] font-semibold leading-tight">{step}</span>
                </li>
              ))}
            </ol>
          </div>
          <div className="story-rise flex w-[460px] shrink-0 flex-col justify-center gap-4" style={{ animationDelay: "500ms" }}>
            {[["When", when], ["Where", plan.address || plan.place], ["Cost", plan.cost], ["Weather", plan.weather]].filter(([, value]) => value).map(([label, value]) => (
              <div key={label} className="rounded-3xl bg-white/15 px-6 py-4">
                <p className="text-xl font-semibold text-white/75">{label}</p>
                <p className="text-[28px] font-semibold leading-tight">{value}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {slide === "calendar" && (
        <div key="calendar" className="relative flex min-h-0 flex-1 items-center justify-center gap-20 px-20 pb-20">
          <div className="flex flex-col items-start gap-8">
            <p className="story-rise font-display text-[96px] leading-none">Make it a plan?</p>
            <p className="story-rise text-[34px] font-semibold text-white/95" style={{ animationDelay: "120ms" }}>{plan.title}, {when.charAt(0).toLowerCase() + when.slice(1)}</p>
            {plan.calendarEventId ? (
              <p className="story-rise flex items-center gap-4 rounded-full bg-white/25 px-9 py-5 text-[34px] font-bold" style={{ animationDelay: "240ms" }}>
                <CalendarCheck className="h-10 w-10" /> It&rsquo;s on our calendar
              </p>
            ) : (
              <button type="button" disabled={adding} onClick={(event) => { event.stopPropagation(); void addToCalendar(); }}
                className="story-rise flex items-center gap-4 rounded-full bg-white px-10 py-6 text-[36px] font-bold shadow-lg active:scale-95 disabled:opacity-70"
                style={{ animationDelay: "240ms", color: "oklch(0.42 0.1 160)" }}>
                <CalendarPlus className="h-11 w-11" /> {adding ? "Adding..." : "Add to our calendar"}
              </button>
            )}
            {failed && <p className="text-2xl font-semibold">That didn&rsquo;t save. Tap the button to try again.</p>}
          </div>
          <div className="story-rise" style={{ animationDelay: "380ms" }} onClick={(event) => event.stopPropagation()}>
            <SlideQr url={plan.phoneUrl} label="Scan to add it to your phone" />
          </div>
        </div>
      )}
    </div>
  );
}
