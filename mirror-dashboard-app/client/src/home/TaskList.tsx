import { useEffect, useRef, useState } from "react";
import { Check, CheckCircle2 } from "lucide-react";
import type { Task } from "@mirror-dashboard/shared";
import { updateTask } from "../api";
import { SectionHead } from "./SectionHead";
import { dueLabel } from "./homeText";

const UNDO_MS = 5000;

/** A real checklist that fills the column and drags to scroll. A finished task stays, ticked, for five seconds with an Undo. */
export function TaskList({ tasks, ready, now, onOpen }: { tasks: Task[]; ready: boolean; now: Date; onOpen: () => void }) {
  // Finished tasks and where they sat, so the list does not jump under a finger.
  const [finishing, setFinishing] = useState<Array<{ task: Task; index: number }>>([]);
  // Saved as done, but maybe still in a list fetched before that.
  const [gone, setGone] = useState<Set<number>>(() => new Set());
  const [problem, setProblem] = useState<{ id: number; text: string } | null>(null);
  const timers = useRef(new Map<number, number>());
  const saving = useRef(new Map<number, Promise<unknown>>());

  useEffect(() => {
    setGone((current) => {
      const still = [...current].filter((id) => tasks.some((task) => task.id === id));
      return still.length === current.size ? current : new Set(still);
    });
  }, [tasks]);
  useEffect(() => () => timers.current.forEach((timer) => window.clearTimeout(timer)), []);

  const ticked = new Set(finishing.map((entry) => entry.task.id));
  const open = tasks.filter((task) => !task.completed && !gone.has(task.id) && !ticked.has(task.id));
  const rows = [...open];
  for (const entry of [...finishing].sort((a, b) => a.index - b.index)) rows.splice(entry.index, 0, entry.task);

  // Saves for one task go in order, so an Undo always lands after the tick it undoes.
  function save(id: number, completed: boolean) {
    const next = (saving.current.get(id) ?? Promise.resolve()).catch(() => undefined).then(() => updateTask(id, { completed }));
    saving.current.set(id, next);
    return next;
  }
  function untick(id: number) {
    window.clearTimeout(timers.current.get(id));
    timers.current.delete(id);
    setFinishing((current) => current.filter((entry) => entry.task.id !== id));
  }
  function finish(task: Task) {
    setProblem(null);
    setFinishing((current) => [...current, { task, index: rows.findIndex((row) => row.id === task.id) }]);
    timers.current.set(task.id, window.setTimeout(() => {
      setGone((current) => new Set(current).add(task.id));
      untick(task.id);
    }, UNDO_MS));
    save(task.id, true).catch(() => {
      untick(task.id);
      setGone((current) => new Set([...current].filter((id) => id !== task.id)));
      setProblem({ id: task.id, text: "Not saved. Tap the circle to try again." });
    });
  }
  function undo(task: Task) {
    untick(task.id);
    save(task.id, false).catch(() => {
      setGone((current) => new Set(current).add(task.id));
      setProblem({ id: task.id, text: "Couldn’t undo that. Reopen it from the Tasks tab." });
    });
  }

  const lost = problem && !rows.some((row) => row.id === problem.id) ? problem.text : "";
  return (
    <section aria-label="Tasks" className="flex min-h-0 flex-1 flex-col gap-1">
      <SectionHead icon={CheckCircle2} title="Tasks" aside={open.length > 0 ? `${open.length} to do` : undefined} onOpen={onOpen} />
      <p role="status" className="text-xl font-semibold text-amber-800 empty:hidden dark:text-amber-200">{lost}</p>
      <p role="status" className="sr-only">{finishing.length ? `${finishing[finishing.length - 1].task.title} finished. Undo is available for five seconds.` : ""}</p>
      {!rows.length && <p className="text-xl text-amb-muted">{ready ? <>Nothing to do. Say &ldquo;Hey Siri, add a task&rdquo; to add one.</> : "Loading tasks…"}</p>}
      <ul className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto">
        {rows.map((task) => {
          const done = ticked.has(task.id);
          const due = dueLabel(task.dueDate, now);
          return (
            <li key={task.id} className="flex min-w-0 shrink-0 items-center gap-3">
              <button type="button" onClick={() => (done ? undo(task) : finish(task))} aria-pressed={done} aria-label={`Finish ${task.title}`}
                className="flex h-14 w-14 shrink-0 items-center justify-center active:scale-90">
                <span className={`flex h-9 w-9 items-center justify-center rounded-full border-2 ${done ? "border-amb-accent bg-amb-accent text-amb-accent-ink" : "border-amb-muted"}`}>
                  {done && <Check className="h-6 w-6" strokeWidth={3} />}
                </span>
              </button>
              <button type="button" onClick={onOpen} className="min-w-0 flex-1 text-left">
                <span className={`line-clamp-2 text-2xl font-semibold leading-7 ${done ? "text-amb-muted line-through" : "text-amb-ink"}`}>{task.title}</span>
                {problem?.id === task.id
                  ? <span role="status" className="block text-xl font-semibold leading-6 text-amber-800 dark:text-amber-200">{problem.text}</span>
                  : due && !done && <span className={`block text-xl leading-6 ${due.late ? "font-semibold text-amber-800 dark:text-amber-200" : "text-amb-muted"}`}>{due.text}</span>}
              </button>
              {done && <button type="button" onClick={() => undo(task)} className="h-14 shrink-0 rounded-full border border-amb-border bg-amb-card px-6 text-xl font-semibold text-amb-ink active:scale-95">Undo</button>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
