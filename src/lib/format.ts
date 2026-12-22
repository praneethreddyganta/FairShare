/** minor units (paise) -> "₹240" or "₹240.50" */
export function money(minor: number, cur = "₹"): string {
  const neg = minor < 0;
  const abs = Math.abs(minor);
  const whole = Math.floor(abs / 100);
  const frac = abs % 100;
  const s = frac === 0 ? `${whole}` : `${whole}.${String(frac).padStart(2, "0")}`;
  return `${neg ? "-" : ""}${cur}${s}`;
}

/** "240.5" -> 24050. Returns null for invalid input. */
export function toMinor(input: string): number | null {
  const t = input.trim();
  const n = Number(t);
  if (!t || !Number.isFinite(n) || n < 0) return null;
  return Math.round(n * 100);
}

export function timeAgo(iso: string): string {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

/** accept a full invite link or a bare code */
export function extractCode(input: string): string {
  const t = input.trim();
  const m = t.match(/\/join\/([A-Za-z0-9]+)/);
  return m ? m[1] : t;
}
