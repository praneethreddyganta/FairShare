"use client";

import { useMemo, useState } from "react";
import { getSupabase } from "@/lib/supabase/client";
import { computeBalances } from "@/lib/balances";
import { money } from "@/lib/format";
import { btnPrimary, card, label } from "./ui";
import type { GroupData } from "./GroupApp";

export default function BalancesTab({ data, reload }: { data: GroupData; reload: () => Promise<void> }) {
  const { group, members, item, purchases, logs } = data;
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const livePurchases = useMemo(() => purchases.filter((p) => !p.deleted_at), [purchases]);
  const liveLogs = useMemo(() => logs.filter((l) => !l.deleted_at), [logs]);
  const res = useMemo(
    () =>
      computeBalances(
        livePurchases.map((p) => ({ id: p.id, qty: p.qty, amount: p.amount, paidBy: p.paid_by, date: p.purchased_at })),
        liveLogs.map((l) => ({ id: l.id, memberId: l.member_id, qty: l.qty, at: l.eaten_at })),
      ),
    [livePurchases, liveLogs],
  );

  const name = (id: string) => members.find((m) => m.id === id)?.display_name ?? "?";
  const involved = Object.keys(res.eaten).concat(Object.keys(res.credit)).filter((v, i, a) => a.indexOf(v) === i);
  const cur = group.currency;

  async function settle() {
    if (!window.confirm("Mark this cycle as settled? Entries are archived and leftover stock carries over.")) return;
    setBusy(true);
    setErr(null);
    // unused units carry over as a fresh purchase so the payer is still owed for them
    const carry = livePurchases
      .filter((p) => (res.remaining[p.id] ?? 0) > 0)
      .map((p) => ({
        item_id: item.id,
        qty: res.remaining[p.id],
        amount: Math.round((p.amount * res.remaining[p.id]) / p.qty),
        paid_by: p.paid_by,
        purchased_at: p.purchased_at,
      }));
    const stamps = [...livePurchases.map((p) => p.created_at), ...liveLogs.map((l) => l.created_at)].sort();
    const asOf = stamps[stamps.length - 1];
    const { error } = await getSupabase().rpc("apply_settlement", {
      p_group: group.id,
      p_as_of: asOf,
      p_transfers: res.transfers,
      p_carry: carry,
    });
    setBusy(false);
    if (error) return setErr(error.message);
    await reload();
  }

  const nothing = livePurchases.length === 0 && liveLogs.length === 0;

  return (
    <div className="space-y-4">
      <div className={card}>
        <p className={label}>Who pays whom</p>
        {res.transfers.length === 0 ? (
          <p className="mt-2 text-stone-500">{nothing ? "Nothing logged yet." : "All square."}</p>
        ) : (
          <ul className="mt-2 space-y-2">
            {res.transfers.map((t, i) => (
              <li key={i} className="flex items-center justify-between rounded-xl bg-amber-50 px-3 py-2 text-stone-900">
                <span>
                  <b>{name(t.from)}</b> → <b>{name(t.to)}</b>
                </span>
                <span className="font-bold">{money(t.amount, cur)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className={card}>
        <p className={label}>This cycle</p>
        <table className="mt-2 w-full text-sm">
          <thead className="text-left text-stone-500">
            <tr>
              <th className="py-1 font-medium">Name</th>
              <th className="py-1 text-right font-medium">Ate</th>
              <th className="py-1 text-right font-medium">Owes</th>
              <th className="py-1 text-right font-medium">Net</th>
            </tr>
          </thead>
          <tbody>
            {involved.map((id) => (
              <tr key={id} className="border-t border-stone-100 dark:border-stone-800">
                <td className="py-2">{name(id)}</td>
                <td className="py-2 text-right">{res.eaten[id] ?? 0}</td>
                <td className="py-2 text-right">{money(res.cost[id] ?? 0, cur)}</td>
                <td className={`py-2 text-right font-semibold ${(res.net[id] ?? 0) >= 0 ? "text-green-600" : "text-red-600"}`}>
                  {(res.net[id] ?? 0) > 0 ? "+" : ""}
                  {money(res.net[id] ?? 0, cur)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-3 text-xs text-stone-500">
          Each {item.unit} costs what its own purchase cost (oldest first). Net = what you&apos;ve been credited for what others ate from
          your purchases, minus what you ate. Stock left: {res.stock}.
        </p>
      </div>

      {err && <p className="rounded-lg bg-red-100 px-3 py-2 text-sm text-red-700">{err}</p>}
      {res.uncovered > 0 && (
        <p className="rounded-xl bg-amber-100 px-3 py-2 text-sm text-amber-900">
          Add the missing purchase before settling ({res.uncovered} {item.unit}s have no cost yet).
        </p>
      )}
      <button onClick={settle} disabled={busy || nothing || res.uncovered > 0} className={`${btnPrimary} w-full`}>
        Settle up
      </button>
    </div>
  );
}
