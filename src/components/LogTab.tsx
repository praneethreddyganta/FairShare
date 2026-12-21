"use client";

import { useMemo, useRef, useState } from "react";
import { getSupabase } from "@/lib/supabase/client";
import { computeBalances } from "@/lib/balances";
import { money, toMinor } from "@/lib/format";
import { btnGhost, btnPrimary, card, input, label } from "./ui";
import type { GroupData } from "./GroupApp";

const STEPS = [1, 2, 3, 5];

export default function LogTab({ data, reload }: { data: GroupData; reload: () => Promise<void> }) {
  const { group, members, item, purchases, logs, me } = data;
  const active = members.filter((m) => m.status === "active");
  const [err, setErr] = useState<string | null>(null);
  const [undo, setUndo] = useState<{ id: string; text: string } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [showBuy, setShowBuy] = useState(false);

  const res = useMemo(
    () =>
      computeBalances(
        purchases.filter((p) => !p.deleted_at).map((p) => ({ id: p.id, qty: p.qty, amount: p.amount, paidBy: p.paid_by, date: p.purchased_at })),
        logs.filter((l) => !l.deleted_at).map((l) => ({ id: l.id, memberId: l.member_id, qty: l.qty, at: l.eaten_at })),
      ),
    [purchases, logs],
  );

  async function add(memberId: string, qty: number) {
    setErr(null);
    const { data: row, error } = await getSupabase()
      .from("logs")
      .insert({ group_id: group.id, item_id: item.id, member_id: memberId, qty, entered_by: me.id })
      .select("id")
      .single();
    if (error) return setErr(error.message);
    const who = members.find((m) => m.id === memberId)?.display_name ?? "";
    setUndo({ id: row.id, text: `${who} +${qty}` });
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setUndo(null), 7000);
    await reload();
  }

  async function doUndo() {
    if (!undo) return;
    const { error } = await getSupabase().from("logs").update({ deleted_at: new Date().toISOString() }).eq("id", undo.id);
    if (error) return setErr(error.message);
    setUndo(null);
    await reload();
  }

  const sorted = [...active].sort((a, b) => (a.id === me.id ? -1 : b.id === me.id ? 1 : 0));

  return (
    <div className="space-y-4">
      <div className={`${card} flex items-center justify-between`}>
        <div>
          <p className={label}>In stock</p>
          <p className="text-3xl font-bold">
            {res.stock} <span className="text-base font-normal text-stone-500">{item.unit}s</span>
          </p>
        </div>
        <button onClick={() => setShowBuy((s) => !s)} className={btnGhost}>
          {showBuy ? "Close" : "+ Bought"}
        </button>
      </div>

      {res.uncovered > 0 && (
        <p className="rounded-xl bg-amber-100 px-3 py-2 text-sm text-amber-900">
          {res.uncovered} {item.unit}s were eaten but no purchase covers them yet. Add the purchase and costs fix themselves.
        </p>
      )}

      {showBuy && (
        <PurchaseForm
          data={data}
          onDone={async () => {
            setShowBuy(false);
            await reload();
          }}
        />
      )}

      {err && <p className="rounded-lg bg-red-100 px-3 py-2 text-sm text-red-700">{err}</p>}

      <div className="space-y-3">
        {sorted.map((m) => (
          <div key={m.id} className={card}>
            <div className="mb-3 flex items-baseline justify-between">
              <p className="font-semibold">
                {m.display_name}
                {m.id === me.id && <span className="ml-2 text-xs text-amber-600">you</span>}
              </p>
              <p className="text-sm text-stone-500">
                {res.eaten[m.id] ?? 0} eaten · {money(res.cost[m.id] ?? 0, group.currency)}
              </p>
            </div>
            <div className="grid grid-cols-4 gap-2">
              {STEPS.map((n) => (
                <button
                  key={n}
                  onClick={() => add(m.id, n)}
                  className="rounded-xl bg-amber-500 py-3 text-lg font-bold text-stone-900 active:scale-95"
                >
                  +{n}
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>

      {undo && (
        <div className="fixed inset-x-4 bottom-20 mx-auto flex max-w-md items-center justify-between rounded-xl bg-stone-900 px-4 py-3 text-stone-50 shadow-lg">
          <span>Logged {undo.text}</span>
          <button onClick={doUndo} className="font-semibold text-amber-400">
            Undo
          </button>
        </div>
      )}
    </div>
  );
}

function PurchaseForm({ data, onDone }: { data: GroupData; onDone: () => Promise<void> }) {
  const { group, members, item, me } = data;
  const active = members.filter((m) => m.status === "active");
  const [qty, setQty] = useState("30");
  const [amount, setAmount] = useState("");
  const [paidBy, setPaidBy] = useState(me.id);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const q = Number.parseInt(qty, 10);
    const a = toMinor(amount);
    if (!Number.isInteger(q) || q <= 0) return setErr("Enter how many were bought.");
    if (a === null) return setErr("Enter the total price.");
    setBusy(true);
    setErr(null);
    const { error } = await getSupabase()
      .from("purchases")
      .insert({ group_id: group.id, item_id: item.id, qty: q, amount: a, paid_by: paidBy, created_by: me.id });
    setBusy(false);
    if (error) return setErr(error.message);
    await onDone();
  }

  return (
    <form onSubmit={submit} className={`${card} space-y-3`}>
      <p className="font-semibold">New purchase</p>
      <div className="grid grid-cols-2 gap-2">
        <label className="space-y-1">
          <span className={label}>How many</span>
          <input value={qty} onChange={(e) => setQty(e.target.value)} inputMode="numeric" className={`${input} w-full`} />
        </label>
        <label className="space-y-1">
          <span className={label}>Total ({group.currency})</span>
          <input value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" placeholder="240" className={`${input} w-full`} />
        </label>
      </div>
      <label className="block space-y-1">
        <span className={label}>Who paid</span>
        <select value={paidBy} onChange={(e) => setPaidBy(e.target.value)} className={`${input} w-full`}>
          {active.map((m) => (
            <option key={m.id} value={m.id}>
              {m.display_name}
            </option>
          ))}
        </select>
      </label>
      {amount && Number.parseInt(qty, 10) > 0 && toMinor(amount) !== null && (
        <p className="text-sm text-stone-500">
          = {money(Math.round((toMinor(amount) ?? 0) / Number.parseInt(qty, 10)), group.currency)} per {item.unit}
        </p>
      )}
      {err && <p className="text-sm text-red-600">{err}</p>}
      <button disabled={busy} className={`${btnPrimary} w-full`}>
        Save purchase
      </button>
    </form>
  );
}
