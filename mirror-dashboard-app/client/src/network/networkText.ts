import type { NetworkDevice, NetworkDeviceKind, SpeedReading } from "@mirror-dashboard/shared";

export const KIND_LABELS: Record<NetworkDeviceKind, string> = {
  phone: "Mobile",
  computer: "Computers",
  tv: "TV and games",
  home: "Smart home",
  other: "Other"
};

/** The branches of the map, leaving out kinds the house has none of. */
export function groupDevices(devices: NetworkDevice[]) {
  return (Object.keys(KIND_LABELS) as NetworkDeviceKind[])
    .map((kind) => {
      const members = devices.filter((device) => device.kind === kind);
      return { kind, label: KIND_LABELS[kind], devices: members, online: members.filter((device) => device.online).length };
    })
    .filter((group) => group.devices.length > 0);
}

const MAX_COLUMNS = 6;
const TALL = 7;

/** How many columns each branch gets: long ones take the spare ones, so less of the map needs scrolling. */
export function branchColumns(sizes: number[]): number[] {
  const columns = sizes.map(() => 1);
  const rows = (index: number) => Math.ceil(sizes[index] / columns[index]);
  while (columns.reduce((sum, count) => sum + count, 0) < MAX_COLUMNS) {
    const tallest = sizes.reduce((best, _, index) => (rows(index) > rows(best) ? index : best), 0);
    if (!sizes.length || rows(tallest) <= TALL) break;
    columns[tallest] += 1;
  }
  return columns;
}

/** Fills the first column, then the next, keeping the list's order down each one. */
export function splitColumns<T>(items: T[], columns: number): T[][] {
  const rows = Math.ceil(items.length / columns);
  return Array.from({ length: columns }, (_, index) => items.slice(index * rows, (index + 1) * rows)).filter((column) => column.length > 0);
}

export function deviceName(device: NetworkDevice): string {
  return device.name ?? "Unnamed device";
}

export function agoText(iso: string, now: Date): string {
  const minutes = Math.max(0, Math.round((now.getTime() - Date.parse(iso)) / 60_000));
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} ${hours === 1 ? "hour" : "hours"} ago`;
  const days = Math.round(hours / 24);
  return `${days} ${days === 1 ? "day" : "days"} ago`;
}

/** Whole numbers from 10 up; a slow line keeps its decimal. */
export function speedText(mbps: number): string {
  return mbps >= 10 ? String(Math.round(mbps)) : mbps.toFixed(1);
}

/** What the speed is good for, in the family's terms (Netflix asks 15 Mbps for one 4K stream). */
export function speedVerdict(downMbps: number): string {
  const streams = Math.floor(downMbps / 15);
  if (streams >= 10) return "Plenty for the whole house at once";
  if (streams >= 2) return `Enough for about ${streams} 4K shows at once`;
  if (downMbps >= 5) return "Enough for one HD show";
  return "Slow: shows may stop to load";
}

/** A round number just above the fastest reading, for the top of the chart. */
export function chartTop(speeds: SpeedReading[]): number {
  const max = Math.max(1, ...speeds.map((speed) => speed.downMbps));
  const step = 10 ** Math.floor(Math.log10(max));
  return [1, 2, 3, 4, 5, 6, 8, 10].map((factor) => factor * step).find((top) => top >= max) ?? max;
}
