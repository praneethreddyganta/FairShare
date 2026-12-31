// How much is left, how fast it goes, and when to warn. Pure functions, no I/O.

const DAY = 86_400_000;
/** average over at most this many recent days */
export const WINDOW_DAYS = 14;
/** below this much history the average means little, so FALLBACK_LOW is used */
export const MIN_DAYS = 3;
export const FALLBACK_LOW = 10;

type Eaten = { qty: number; at: string };

/** Average units eaten per day, or null when there is not enough history yet. */
export function perDay(logs: Eaten[], now = Date.now()): number | null {
  const times = logs.map((l) => new Date(l.at).getTime()).filter((t) => t <= now);
  if (times.length === 0) return null;
  const days = Math.min(WINDOW_DAYS, (now - Math.min(...times)) / DAY);
  if (days < MIN_DAYS) return null;
  const since = now - days * DAY;
  const total = logs.reduce((s, l) => {
    const t = new Date(l.at).getTime();
    return t >= since && t <= now ? s + l.qty : s;
  }, 0);
  return total / days;
}

export type StockStatus = {
  stock: number;
  perDay: number | null;
  /** warn when stock is below this */
  lowBelow: number;
  low: boolean;
};

/** Low = less than one average day left (or fewer than 10 until there is an average). */
export function stockStatus(stock: number, logs: Eaten[], now = Date.now()): StockStatus {
  const avg = perDay(logs, now);
  const lowBelow = avg === null ? FALLBACK_LOW : Math.max(1, avg);
  return { stock, perDay: avg, lowBelow, low: stock < lowBelow };
}

/** Units left = bought - eaten, never negative (matches computeBalances().stock). */
export function unitsLeft(purchases: { qty: number }[], logs: { qty: number }[]): number {
  const sum = (rows: { qty: number }[]) => rows.reduce((s, r) => s + r.qty, 0);
  return Math.max(0, sum(purchases) - sum(logs));
}
