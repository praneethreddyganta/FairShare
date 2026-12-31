// Which amounts to offer as one-tap buttons. Pure functions, no I/O.

type Eaten = { memberId: string; qty: number; at: string };

const DEFAULTS = [1, 2, 3];

/** Amounts by how often they were logged; the more recent one wins a tie. */
function ranked(logs: Eaten[]): number[] {
  const seen = new Map<number, { n: number; last: string }>();
  for (const l of logs) {
    const s = seen.get(l.qty);
    seen.set(l.qty, { n: (s?.n ?? 0) + 1, last: s && s.last > l.at ? s.last : l.at });
  }
  return [...seen].sort(([, a], [, b]) => b.n - a.n || (a.last < b.last ? 1 : -1)).map(([qty]) => qty);
}

/**
 * The person's own usual amounts first, then the flat's, then 1/2/3.
 * `amounts` is sorted small to large; `usual` is the person's most common one, if any.
 */
export function quickAmounts(memberId: string, logs: Eaten[], count = 3): { amounts: number[]; usual: number | null } {
  const own = ranked(logs.filter((l) => l.memberId === memberId));
  const amounts = [...new Set([...own, ...ranked(logs), ...DEFAULTS])].slice(0, count).sort((a, b) => a - b);
  return { amounts, usual: own[0] ?? null };
}
