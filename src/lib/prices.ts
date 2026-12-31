// Price per unit over time. Pure functions, no I/O. Money is in minor units (paise).

export type Buy = { id: string; qty: number; amount: number; at: string };
export type PricePoint = Buy & {
  /** price of one unit, not rounded */
  unit: number;
  /** difference from the purchase before it, null for the first */
  change: number | null;
};
export type Trend = { dir: "up" | "down" | "steady"; pct: number; usual: number };

/** Oldest first. Free stock says nothing about prices, so it is left out. */
export function pricePoints(buys: Buy[]): PricePoint[] {
  const sorted = buys.filter((b) => b.amount > 0 && b.qty > 0).sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
  return sorted.map((b, i) => {
    const unit = b.amount / b.qty;
    const prev = sorted[i - 1];
    return { ...b, unit, change: prev ? unit - prev.amount / prev.qty : null };
  });
}

/** Latest price against the average of up to three purchases before it. Under 2% counts as steady. */
export function priceTrend(points: PricePoint[]): Trend | null {
  if (points.length < 2) return null;
  const before = points.slice(-4, -1);
  const usual = before.reduce((s, p) => s + p.unit, 0) / before.length;
  const pct = ((points[points.length - 1].unit - usual) / usual) * 100;
  return { dir: Math.abs(pct) < 2 ? "steady" : pct > 0 ? "up" : "down", pct, usual };
}

/** Money spent in the month of `now` (offset 0) or an earlier month (offset -1, ...), in local time. */
export function spentInMonth(buys: Buy[], offset = 0, now = new Date()): number {
  const from = new Date(now.getFullYear(), now.getMonth() + offset, 1).getTime();
  const to = new Date(now.getFullYear(), now.getMonth() + offset + 1, 1).getTime();
  return buys.reduce((s, b) => {
    const t = new Date(b.at).getTime();
    return t >= from && t < to ? s + b.amount : s;
  }, 0);
}
