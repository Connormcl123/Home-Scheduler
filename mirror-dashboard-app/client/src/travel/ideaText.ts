import type { TravelDeal } from "@mirror-dashboard/shared";

/** The dollars in "$1,100" or "About $450"; the top of a range, so a bar never undersells. */
export function amountOf(text: string | null | undefined): number | null {
  const amounts = [...(text ?? "").matchAll(/\d[\d,]*/g)].map((match) => Number(match[0].replace(/,/g, "")));
  return amounts.length ? Math.max(...amounts) : null;
}

/** Cheapest first, with any trip that has no price at the end. */
export function byCost(deals: TravelDeal[]): TravelDeal[] {
  return [...deals].sort((a, b) => (amountOf(a.estCost) ?? Infinity) - (amountOf(b.estCost) ?? Infinity));
}

/** "Williamsburg, Virginia" fits a tile as "Williamsburg"; "Washington, D.C." needs all of it. */
export function shortPlace(destination: string): string {
  return /\bD\.?C\b/.test(destination) ? destination : destination.split(",")[0].trim();
}

/** "Long weekend (3 nights)" is said at a glance by "3 nights". */
export function shortLength(tripLength: string | null | undefined): string | null {
  return /\(([^)]+)\)/.exec(tripLength ?? "")?.[1] ?? tripLength ?? null;
}

export type BudgetBar = { label: string; amount: string; share: number };

/** Each part of the budget against the biggest one; null when any part has no number to draw. */
export function budgetBars(rows: TravelDeal["detail"]["budgetBreakdown"]): BudgetBar[] | null {
  const amounts = rows.map((row) => amountOf(row.amount));
  const top = Math.max(0, ...amounts.map((amount) => amount ?? 0));
  if (!rows.length || !top || amounts.includes(null)) return null;
  return rows.map((row, index) => ({ label: row.label.replace(/\s*\([^)]*\)/, ""), amount: row.amount, share: amounts[index]! / top }));
}

/** "2027-01-04" as "Mon, Jan 4". */
export function writtenOn(date: string): string {
  return new Date(`${date}T12:00:00`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
}
