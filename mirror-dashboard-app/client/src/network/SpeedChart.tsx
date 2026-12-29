import { type PointerEvent as ReactPointerEvent, useState } from "react";
import type { SpeedReading } from "@mirror-dashboard/shared";
import { chartTop, speedText } from "./networkText";

const WIDTH = 372;
const HEIGHT = 250;
const LEFT = 44;
const TOP = 12;
const BOTTOM = 26;
const DAY = 24 * 60 * 60 * 1000;

/** Download speed over the last week. Touch or drag along it to read any test. */
export function SpeedChart({ speeds, now }: { speeds: SpeedReading[]; now: Date }) {
  const [picked, setPicked] = useState<string | null>(null);
  const end = now.getTime();
  const recent = speeds.filter((speed) => end - Date.parse(speed.measuredAt) <= 7 * DAY);
  if (recent.length < 2) return <p className="mt-3 text-lg text-amb-muted">The week's history builds up as tests run, every 6 hours.</p>;

  const top = chartTop(recent);
  // Starts at the first test until there is a full week, so new data is not squeezed into a corner.
  const start = Date.parse(recent[0].measuredAt);
  const x = (iso: string) => LEFT + ((Date.parse(iso) - start) / Math.max(1, end - start)) * (WIDTH - LEFT - 8);
  const y = (mbps: number) => TOP + (1 - mbps / top) * (HEIGHT - TOP - BOTTOM);
  const shown = recent.find((speed) => speed.measuredAt === picked) ?? recent[recent.length - 1];
  const when = new Date(shown.measuredAt).toLocaleString("en-US", { weekday: "short", hour: "numeric", minute: "2-digit" });
  const dayLabel = (time: number) => new Date(time).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });

  function pick(event: ReactPointerEvent<SVGSVGElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    const at = ((event.clientX - box.left) / box.width) * WIDTH;
    setPicked(recent.reduce((best, speed) => (Math.abs(x(speed.measuredAt) - at) < Math.abs(x(best.measuredAt) - at) ? speed : best)).measuredAt);
  }

  return (
    <div className="mt-3">
      <p className="text-lg text-amb-muted"><span className="font-semibold text-amb-ink">{speedText(shown.downMbps)} Mbps</span> on {when}</p>
      <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} className="mt-1 w-full touch-none" role="img" aria-label={`Download speed this week, ${speedText(shown.downMbps)} megabits per second on ${when}`} onPointerDown={pick} onPointerMove={(event) => { if (event.buttons) pick(event); }}>
        {[0, top / 2, top].map((tick) => (
          <g key={tick}>
            <line x1={LEFT} x2={WIDTH - 8} y1={y(tick)} y2={y(tick)} stroke="var(--amb-muted)" strokeOpacity={tick ? 0.2 : 0.5} />
            <text x={LEFT - 8} y={y(tick) + 5} textAnchor="end" fontSize={14} fill="var(--amb-muted)">{tick < 10 ? tick : Math.round(tick)}</text>
          </g>
        ))}
        <polyline points={recent.map((speed) => `${x(speed.measuredAt)},${y(speed.downMbps)}`).join(" ")} fill="none" stroke="var(--amb-accent)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        <line x1={x(shown.measuredAt)} x2={x(shown.measuredAt)} y1={TOP} y2={HEIGHT - BOTTOM} stroke="var(--amb-muted)" strokeOpacity={0.45} />
        <circle cx={x(shown.measuredAt)} cy={y(shown.downMbps)} r={5} fill="var(--amb-accent)" stroke="var(--amb-sheet)" strokeWidth={2} />
        <text x={LEFT} y={HEIGHT - 5} fontSize={14} fill="var(--amb-muted)">{dayLabel(start)}</text>
        <text x={WIDTH - 8} y={HEIGHT - 5} fontSize={14} textAnchor="end" fill="var(--amb-muted)">Now</text>
      </svg>
    </div>
  );
}
