// FIFO balance logic. Pure functions, no I/O. All money is in minor units (paise).

export type Purchase = {
  id: string;
  qty: number; // units bought (e.g. 30 eggs)
  amount: number; // total price in minor units
  paidBy: string; // member id
  date: string; // ISO date/time, used for FIFO order
};

export type Log = {
  id: string;
  memberId: string;
  qty: number; // units eaten
  at: string; // ISO date/time
};

export type Transfer = { from: string; to: string; amount: number };

export type BalanceResult = {
  /** what each member owes for what they ate (minor units) */
  cost: Record<string, number>;
  /** what each payer has been credited: price of units eaten from their purchases */
  credit: Record<string, number>;
  /** credit - cost. Sums to exactly 0. Positive = is owed money. */
  net: Record<string, number>;
  /** units eaten per member */
  eaten: Record<string, number>;
  /** units left in stock */
  stock: number;
  /** units eaten that no purchase covers yet (cost them 0 until a purchase is added) */
  uncovered: number;
  /** remaining units per purchase */
  remaining: Record<string, number>;
  /** minimal-ish list of payments that settle everyone */
  transfers: Transfer[];
};

const byTime = <T extends { id: string }>(key: (x: T) => string) => (a: T, b: T) => {
  const ka = key(a);
  const kb = key(b);
  if (ka < kb) return -1;
  if (ka > kb) return 1;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
};

export function computeBalances(purchasesIn: Purchase[], logsIn: Log[]): BalanceResult {
  const purchases = purchasesIn
    .filter((p) => p.qty > 0)
    .slice()
    .sort(byTime<Purchase>((p) => p.date));
  const logs = logsIn
    .filter((l) => l.qty > 0)
    .slice()
    .sort(byTime<Log>((l) => l.at));

  const remaining: Record<string, number> = {};
  for (const p of purchases) remaining[p.id] = p.qty;

  const costF: Record<string, number> = {};
  const creditF: Record<string, number> = {};
  const eaten: Record<string, number> = {};
  const ids = new Set<string>();
  for (const p of purchases) ids.add(p.paidBy);
  for (const l of logs) ids.add(l.memberId);
  for (const id of ids) {
    costF[id] = 0;
    creditF[id] = 0;
    eaten[id] = 0;
  }

  let pi = 0;
  let uncovered = 0;
  for (const log of logs) {
    eaten[log.memberId] += log.qty;
    let need = log.qty;
    while (need > 0 && pi < purchases.length) {
      const p = purchases[pi];
      const avail = remaining[p.id];
      if (avail <= 0) {
        pi++;
        continue;
      }
      const take = Math.min(need, avail);
      const chunk = (p.amount * take) / p.qty;
      costF[log.memberId] += chunk;
      creditF[p.paidBy] += chunk;
      remaining[p.id] -= take;
      need -= take;
    }
    uncovered += need;
  }

  // Round nets so they sum to exactly 0 (largest-remainder method).
  const netF: Record<string, number> = {};
  for (const id of ids) netF[id] = creditF[id] - costF[id];
  const net = roundZeroSum(netF);

  const cost: Record<string, number> = {};
  const credit: Record<string, number> = {};
  for (const id of ids) {
    cost[id] = Math.round(costF[id]);
    credit[id] = Math.round(creditF[id]);
  }

  const stock = purchases.reduce((s, p) => s + remaining[p.id], 0);
  return { cost, credit, net, eaten, stock, uncovered, remaining, transfers: settle(net) };
}

/** Round to integers so that the total stays exactly 0. */
export function roundZeroSum(values: Record<string, number>): Record<string, number> {
  const keys = Object.keys(values).sort();
  const floors: Record<string, number> = {};
  let sum = 0;
  for (const k of keys) {
    floors[k] = Math.floor(values[k] + 1e-9);
    sum += floors[k];
  }
  // sum <= 0 here (values sum to ~0); hand out the missing units by largest fractional part
  let missing = Math.round(-sum);
  const order = keys
    .map((k) => ({ k, frac: values[k] - floors[k] }))
    .sort((a, b) => b.frac - a.frac || (a.k < b.k ? -1 : 1));
  const out = { ...floors };
  for (let i = 0; missing > 0 && order.length > 0; i = (i + 1) % order.length) {
    out[order[i].k] += 1;
    missing--;
  }
  return out;
}

/** Greedy settlement: biggest debtor pays biggest creditor. */
export function settle(net: Record<string, number>): Transfer[] {
  const debtors = Object.entries(net)
    .filter(([, v]) => v < 0)
    .map(([id, v]) => ({ id, v: -v }))
    .sort((a, b) => b.v - a.v || (a.id < b.id ? -1 : 1));
  const creditors = Object.entries(net)
    .filter(([, v]) => v > 0)
    .map(([id, v]) => ({ id, v }))
    .sort((a, b) => b.v - a.v || (a.id < b.id ? -1 : 1));
  const out: Transfer[] = [];
  let i = 0;
  let j = 0;
  while (i < debtors.length && j < creditors.length) {
    const amt = Math.min(debtors[i].v, creditors[j].v);
    if (amt > 0) out.push({ from: debtors[i].id, to: creditors[j].id, amount: amt });
    debtors[i].v -= amt;
    creditors[j].v -= amt;
    if (debtors[i].v === 0) i++;
    if (creditors[j].v === 0) j++;
  }
  return out;
}
