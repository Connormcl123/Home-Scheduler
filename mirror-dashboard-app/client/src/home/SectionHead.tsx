import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";

/** The name above each section, matching the tab it opens; tall enough to tap. */
export function SectionHead({ icon: Icon, title, aside, onOpen }: { icon: LucideIcon; title: string; aside?: ReactNode; onOpen: () => void }) {
  return (
    <h2 className="shrink-0">
      <button type="button" onClick={onOpen} className="flex min-h-11 w-full items-center justify-between gap-4 text-left active:opacity-60">
        <span className="flex items-center gap-2.5 text-xl font-semibold text-amb-muted"><Icon className="h-5 w-5" />{title}</span>
        {aside && <span className="text-xl text-amb-muted">{aside}</span>}
      </button>
    </h2>
  );
}
