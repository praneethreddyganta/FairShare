"use client";

import { useMemo, useState } from "react";
import { getSupabase } from "@/lib/supabase/client";
import { computeBalances } from "@/lib/balances";
import { money } from "@/lib/format";
import { ConfirmSheet } from "./Sheet";
import { btnPrimary, card, errorBox, heading, noteBox } from "./ui";
import type { GroupData } from "./GroupApp";

export default function BalancesTab({ data, reload }: { data: GroupData; reload: () => Promise<void> }) {
  const { group, members, item, purchases, logs } = data;
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);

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
    const { error } = await getSupabase().rpc("apply_settlement", {
      p_group: group.id,
      p_ids: [...livePurchases, ...liveLogs].map((r) => r.id),
      p_transfers: res.transfers,
      p_carry: carry,
    });
    if (error) setErr(error.message);
    await reload(); // also after an error, so a stale screen shows current totals
    setBusy(false);
  }

  const nothing = livePurchases.length === 0 && liveLogs.length === 0;

  return (
    <div className="space-y-6">
      <section>
        <h2 className={heading}>Who pays whom</h2>
        {res.transfers.length === 0 ? (
          <p className="mt-2 text-quiet">{nothing ? "Nothing logged yet." : "All square."}</p>
        ) : (
          <ul className="mt-3 space-y-2">
            {res.transfers.map((t, i) => (
              <li key={i} className={`${card} flex items-center justify-between gap-3 py-3.5 font-medium`}>
                <span>
                  {name(t.from)} → {name(t.to)}
                </span>
                <span className="font-semibold">{money(t.amount, cur)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="border-t border-sand pt-5">
        <h2 className={heading}>This cycle</h2>
        <table className="mt-3 w-full">
          <thead className="bg-beige text-left text-espresso">
            <tr>
              <th className="rounded-l-lg px-3 py-2.5 font-normal">Name</th>
              <th className="px-2 py-2.5 text-right font-normal">Ate</th>
              <th className="px-2 py-2.5 text-right font-normal">Owes</th>
              <th className="rounded-r-lg px-3 py-2.5 text-right font-normal">Net</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-sand tabular-nums">
            {involved.map((id) => {
              const net = res.net[id] ?? 0;
              return (
                <tr key={id}>
                  <td className="px-3 py-3.5">{name(id)}</td>
                  <td className="px-2 py-3.5 text-right">{res.eaten[id] ?? 0}</td>
                  <td className="px-2 py-3.5 text-right">{money(res.cost[id] ?? 0, cur)}</td>
                  <td className={`whitespace-nowrap px-3 py-3.5 text-right font-semibold ${net >= 0 ? "text-owed" : "text-owes"}`}>
                    {net > 0 ? "+" : ""}
                    {money(net, cur)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <p className="mt-3 text-sm leading-relaxed text-quiet">
          Each {item.unit} costs what its own purchase cost (oldest first). Net = what you&apos;ve been credited for what others ate from
          your purchases, minus what you ate. Stock left: {res.stock}.
        </p>
      </section>

      {err && <p className={errorBox}>{err}</p>}
      {res.uncovered > 0 && (
        <p className={noteBox}>
          Add the missing purchase before settling ({res.uncovered} {item.unit}s have no cost yet).
        </p>
      )}
      <button onClick={() => setAsking(true)} disabled={busy || nothing || res.uncovered > 0} className={`${btnPrimary} w-full py-4 text-lg`}>
        Settle up
      </button>
      {asking && (
        <ConfirmSheet
          title="Mark this cycle as settled?"
          text="Entries are archived and leftover stock carries over."
          action="Settle up"
          onConfirm={settle}
          onClose={() => setAsking(false)}
        />
      )}
    </div>
  );
}
