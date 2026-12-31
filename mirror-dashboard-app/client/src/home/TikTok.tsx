import { useEffect, useRef, useState, type ReactNode } from "react";
import { Clapperboard, Scissors, X } from "lucide-react";
import type { PostedClip, TikTokSuggestion } from "@mirror-dashboard/shared";
import { fetchClips, fetchSuggestions, pickSuggestion } from "../api";
import { captionText, postedAgo, suggestionState } from "./homeText";
import { Thumb } from "./Thumb";
import { useFeed } from "./useFeed";

type Open = { kind: "all" } | { kind: "idea"; id: string } | { kind: "clip"; clip: PostedClip };

/** Post ideas and posted clips for Home, and whichever of their sheets is open. */
export function useTikTok() {
  const clips = useFeed(fetchClips, 300_000).data ?? [];
  // Every five minutes, every minute while one is being clipped.
  const [working, setWorking] = useState(false);
  const feed = useFeed(fetchSuggestions, working ? 60_000 : 300_000);
  const ideas = feed.data ?? [];
  const busy = ideas.some((idea) => idea.status === "picked" || idea.status === "clipping");
  useEffect(() => setWorking(busy), [busy]);
  const [stack, setStack] = useState<Open[]>([]);
  return {
    clips,
    ideas,
    stack,
    open: (next: Open) => setStack((current) => [...current, next]),
    back: () => setStack((current) => current.slice(0, -1)),
    pick: async (id: string) => feed.setData(await pickSuggestion(id))
  };
}
type TikTok = ReturnType<typeof useTikTok>;

/** One slim row on Home: the next idea, the latest clip, and a way to the rest. Stacked beside the trips when they show. */
export function TikTokStrip({ tiktok, now, stacked }: { tiktok: TikTok; now: Date; stacked: boolean }) {
  const { ideas, clips, open } = tiktok;
  const idea = ideas.find((item) => item.status === "open") ?? ideas[0];
  const counts = [ideas.length && `${ideas.length} ${ideas.length === 1 ? "idea" : "ideas"}`, clips.length && `${clips.length} ${clips.length === 1 ? "clip" : "clips"}`].filter(Boolean).join(", ");
  return (
    <section aria-label="TikTok" className={stacked ? "grid w-[580px] shrink-0 grid-cols-[minmax(0,1fr)_auto] gap-x-6 gap-y-2" : "flex h-16 items-center gap-10"}>
      {!stacked && (
        <div className="shrink-0">
          <h2 className="flex items-center gap-2.5 text-xl font-semibold leading-7 text-amb-ink"><Clapperboard className="h-5 w-5" /> TikTok</h2>
          <p className="text-xl leading-7 text-amb-muted">{counts}</p>
        </div>
      )}
      {idea && <Row image={idea.thumbnailUrl} wide title={idea.headline} detail={idea.status === "open" ? "Post idea" : suggestionState(idea.status)} strong={idea.status !== "open"} onOpen={() => open({ kind: "idea", id: idea.id })} />}
      {clips[0] && <Row image={clips[0].posterUrl} title={captionText(clips[0].caption)} detail={`Posted ${postedAgo(clips[0].postedAt, now)}`} onOpen={() => open({ kind: "clip", clip: clips[0] })} />}
      <button type="button" onClick={() => open({ kind: "all" })} aria-label={`See all of TikTok: ${counts}`}
        className={`min-h-14 shrink-0 rounded-full border border-amb-border bg-amb-card px-7 text-xl font-semibold text-amb-ink active:scale-95 ${stacked ? "col-start-2 row-span-2 row-start-1 self-center" : ""}`}>
        See all
      </button>
    </section>
  );
}

function Row({ image, wide = false, title, detail, strong = false, onOpen }: { image: string; wide?: boolean; title: string; detail: string; strong?: boolean; onOpen: () => void }) {
  return (
    <button type="button" onClick={onOpen} className="flex h-16 min-w-0 flex-1 items-center gap-4 text-left active:opacity-70">
      <Thumb src={image} className={`h-16 rounded-xl ${wide ? "w-24" : "w-12"}`} />
      <span className="min-w-0">
        <span className="block truncate text-xl font-semibold leading-7 text-amb-ink">{title}</span>
        <span className={`block truncate text-xl leading-7 ${strong ? "font-semibold text-amb-ink" : "text-amb-muted"}`}>{detail}</span>
      </span>
    </button>
  );
}

/** Drawn at the board's root: a sheet inside an animated column would be trapped in it. */
export function TikTokSheets({ tiktok, now }: { tiktok: TikTok; now: Date }) {
  const { stack, back, ideas, clips, open, pick } = tiktok;
  return stack.map((sheet, index) => {
    if (sheet.kind === "clip") return <ClipPlayer key={index} clip={sheet.clip} now={now} onClose={back} />;
    if (sheet.kind === "idea") {
      const idea = ideas.find((item) => item.id === sheet.id);
      return idea ? <IdeaPreview key={index} idea={idea} onPick={() => pick(idea.id)} onClose={back} /> : null;
    }
    return (
      <Sheet key={index} label="TikTok" onClose={back} className="flex h-full w-full max-w-[1500px] flex-col gap-6 rounded-[30px] bg-amb-sheet p-9">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-[38px] leading-none text-amb-ink">TikTok</h2>
          <CloseButton onClose={back} />
        </div>
        <div className="grid min-h-0 flex-1 grid-cols-2 gap-12">
          <SheetList title="Post ideas" empty="No ideas right now. New ones come in twice a day.">
            {ideas.map((idea) => (
              <Row key={idea.id} image={idea.thumbnailUrl} wide title={idea.headline} detail={idea.status === "open" ? `From ${idea.channel}` : suggestionState(idea.status)} strong={idea.status !== "open"} onOpen={() => open({ kind: "idea", id: idea.id })} />
            ))}
          </SheetList>
          <SheetList title="Recent clips" empty="Nothing posted yet.">
            {clips.map((clip) => (
              <Row key={clip.id} image={clip.posterUrl} title={captionText(clip.caption)} detail={[clip.show, postedAgo(clip.postedAt, now)].filter(Boolean).join(", ")} onOpen={() => open({ kind: "clip", clip })} />
            ))}
          </SheetList>
        </div>
      </Sheet>
    );
  });
}

function SheetList({ title, empty, children }: { title: string; empty: string; children: ReactNode[] }) {
  return (
    <section className="flex min-h-0 flex-col gap-4">
      <h3 className="text-2xl font-semibold text-amb-ink">{title}</h3>
      {children.length ? <div className="flex min-h-0 flex-col gap-4 overflow-y-auto [&>*]:shrink-0 [&>*]:grow-0">{children}</div> : <p className="text-xl text-amb-muted">{empty}</p>}
    </section>
  );
}

/** Asking for clips starts real work on the PC, so a tap shows what it is first. */
function IdeaPreview({ idea, onPick, onClose }: { idea: TikTokSuggestion; onPick: () => Promise<void>; onClose: () => void }) {
  const [state, setState] = useState<"ready" | "asking" | "failed">("ready");
  const open = idea.status === "open";
  async function ask() {
    setState("asking");
    try {
      await onPick();
      onClose();
    } catch {
      setState("failed");
    }
  }
  return (
    <Sheet label={idea.headline} onClose={onClose} className="flex w-[1100px] gap-9 rounded-[30px] bg-amb-sheet p-9">
      <Thumb src={idea.thumbnailUrl} className="h-[236px] w-[420px] rounded-2xl" />
      <div className="flex min-w-0 flex-1 flex-col gap-4">
        <h2 className="font-display text-[38px] leading-[1.08] text-amb-ink">{idea.headline}</h2>
        {idea.why && <p className="text-2xl text-amb-ink">{idea.why}</p>}
        <p className="text-xl text-amb-muted">Clips come from &ldquo;{idea.videoTitle}&rdquo; by {idea.channel}, and go to Telegram for approval.</p>
        <p role="status" className="text-xl font-semibold text-amber-800 empty:hidden dark:text-amber-200">
          {state === "failed" ? "That didn’t go through. Check that the PC is on, then try again." : open ? "" : suggestionState(idea.status)}
        </p>
        <div className="mt-auto flex gap-4 pt-3">
          {open && (
            <button type="button" onClick={ask} disabled={state === "asking"} className="touch-button gap-3 bg-amb-accent px-8 text-2xl text-amb-accent-ink">
              <Scissors className="h-7 w-7" /> {state === "asking" ? "Asking…" : "Make clips"}
            </button>
          )}
          <button type="button" onClick={onClose} className="touch-button border border-amb-border bg-amb-well px-8 text-2xl text-amb-ink">{open ? "Not now" : "Close"}</button>
        </div>
      </div>
    </Sheet>
  );
}

/** The clip itself, with sound: it only plays because someone tapped it. */
function ClipPlayer({ clip, now, onClose }: { clip: PostedClip; now: Date; onClose: () => void }) {
  return (
    <Sheet label={captionText(clip.caption)} onClose={onClose} dark className="flex h-full max-h-[1000px] items-center gap-12">
      <video src={clip.videoUrl} poster={clip.posterUrl} autoPlay controls playsInline className="h-full rounded-3xl bg-black" style={{ aspectRatio: "9 / 16" }} />
      <div className="flex w-[520px] flex-col gap-4 text-white">
        {clip.show && <p className="text-2xl font-semibold text-white/75">{clip.show}</p>}
        <p className="font-display text-[38px] leading-tight">{captionText(clip.caption)}</p>
        <p className="text-xl text-white/75">Posted to TikTok {postedAgo(clip.postedAt, now)}</p>
        <button type="button" onClick={onClose} className="touch-button mt-4 w-48 gap-2 bg-white/15 text-white"><X className="h-7 w-7" /> Close</button>
      </div>
    </Sheet>
  );
}

function CloseButton({ onClose }: { onClose: () => void }) {
  return <button type="button" onClick={onClose} className="touch-button !h-16 gap-2 border border-amb-border bg-amb-well px-6 text-amb-ink"><X className="h-7 w-7" /> Close</button>;
}

function Sheet({ label, className, dark = false, onClose, children }: { label: string; className: string; dark?: boolean; onClose: () => void; children: ReactNode }) {
  const panel = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const before = document.activeElement;
    panel.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      // Only the sheet on top answers Escape.
      if (event.key === "Escape" && panel.current?.contains(document.activeElement)) close.current();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      if (before instanceof HTMLElement) before.focus();
    };
  }, []);
  return (
    <div className={`fixed inset-0 z-50 flex items-center justify-center p-8 ${dark ? "bg-slate-950/90" : "bg-slate-950/60"}`} onClick={onClose}>
      <div ref={panel} role="dialog" aria-modal="true" aria-label={label} tabIndex={-1} className={`outline-none ${className}`} onClick={(event) => event.stopPropagation()}>
        {children}
      </div>
    </div>
  );
}
