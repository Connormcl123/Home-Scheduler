/** Likely shipping mail from any store or carrier. Look-alikes are weeded out by the extraction. */
export const SHIPPING_FILTER =
  '-in:spam -in:trash (subject:(shipped OR "out for delivery" OR delivered OR arriving OR "on its way" OR "on the way" OR "order confirmed" OR "order confirmation" OR "your order" OR delivery) OR from:(amazon.com OR ups.com OR fedex.com OR usps.com OR target.com OR walmart.com))';

const FIRST_LOOKBACK = "newer_than:14d";

/** Undelivered packages are cleaned up after 30 days, so older mail has nothing left to update. */
const LONGEST_LOOKBACK_MS = 30 * 86_400_000;

/** The first check reaches back 14 days; later ones overlap the last by an hour for late-indexed mail. */
export function shippingQuery(lastCheckedAt: string | null, now: Date): string {
  const last = lastCheckedAt ? Date.parse(lastCheckedAt) : Number.NaN;
  if (!Number.isFinite(last)) return `${FIRST_LOOKBACK} ${SHIPPING_FILTER}`;
  const from = Math.max(last - 3_600_000, now.getTime() - LONGEST_LOOKBACK_MS);
  return `after:${Math.floor(from / 1000)} ${SHIPPING_FILTER}`;
}
