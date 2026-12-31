"use client";

import { useMemo, useRef, useState } from "react";
import { getSupabase } from "@/lib/supabase/client";
import { computeBalances } from "@/lib/balances";
import { money, toMinor } from "@/lib/format";
import { memeLine, momentFor } from "@/lib/memes";
import { quickAmounts } from "@/lib/habits";
import { rate, units } from "@/lib/messages";
import { pricePoints } from "@/lib/prices";
import { announce } from "@/lib/push";
import { stockStatus } from "@/lib/stock";
import { btnGhost, btnPrimary, errorBox, input, label, noteBox } from "./ui";
import DayField, { atDay, today } from "./DayField";
import QtyStepper from "./QtyStepper";
import Sheet from "./Sheet";
import type { GroupData } from "./GroupApp";
import type { Member } from "@/lib/types";

const MAX_LOG = 1000; // same limit as the logs table

export default function LogTab({ data, reload, startBuying }: { data: GroupData; reload: () => Promise<void>; startBuying: boolean }) {
  const { group, members, item, purchases, logs, allLogs, me, meme } = data;
  const active = members.filter((m) => m.status === "active");
  const [err, setErr] = useState<string | null>(null);
  const [undo, setUndo] = useState<{ id: string; text: string; line: string | null } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [showBuy, setShowBuy] = useState(startBuying);
  const [asking, setAsking] = useState<{ member: Member; qty: number | null } | null>(null);

  const res = useMemo(
    () =>
      computeBalances(
        purchases.filter((p) => !p.deleted_at).map((p) => ({ id: p.id, qty: p.qty, amount: p.amount, paidBy: p.paid_by, date: p.purchased_at })),
        logs.filter((l) => !l.deleted_at).map((l) => ({ id: l.id, memberId: l.member_id, qty: l.qty, at: l.eaten_at })),
      ),
    [purchases, logs],
  );
  // habits and the daily average look past the last settle-up
  const eaten = useMemo(
    () => allLogs.filter((l) => !l.deleted_at).map((l) => ({ memberId: l.member_id, qty: l.qty, at: l.eaten_at })),
    [allLogs],
  );
  const status = useMemo(() => stockStatus(res.stock, eaten), [res.stock, eaten]);
  const quick = useMemo(() => new Map(members.map((m) => [m.id, quickAmounts(m.id, eaten)])), [members, eaten]);

  /** returns an error message, or null when saved */
  async function add(member: Member, qty: number, day: string): Promise<string | null> {
    setErr(null);
    const { data: row, error } = await getSupabase()
      .from("logs")
      .insert({ group_id: group.id, item_id: item.id, member_id: member.id, qty, entered_by: me.id, ...atDay("eaten_at", day) })
      .select("id")
      .single();
    if (error) return error.message;
    announce("log", row.id);
    setAsking(null);
    setUndo({ id: row.id, text: `${member.display_name} +${qty}`, line: memeLine(meme, momentFor(qty), qty, row.id) });
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setUndo(null), 9000);
    await reload();
    return null;
  }

  async function doUndo() {
    if (!undo) return;
    const { error } = await getSupabase().from("logs").update({ deleted_at: new Date().toISOString() }).eq("id", undo.id);
    if (error) return setErr(error.message);
    setUndo(null);
    await reload();
  }

  const sorted = [...active].sort((a, b) => (a.id === me.id ? -1 : b.id === me.id ? 1 : 0));
  const paceText =
    status.perDay === null
      ? "Daily average shows after 3 days of entries"
      : `${res.stock < status.perDay ? "Less than a day" : units(Math.round(res.stock / status.perDay), "day")} left, at ${rate(status.perDay)}`;

  return (
    <div className="space-y-4">
      <div className="relative flex min-h-40 flex-col overflow-hidden rounded-2xl bg-[#775642] p-4 text-white shadow-[0_2px_6px_rgb(91_62_46/0.2)]">
        <div
          aria-hidden
          className="absolute inset-y-0 right-0 w-3/5 bg-[url(/photo-stock.webp)] bg-cover bg-right [mask-image:linear-gradient(to_right,transparent,black_30%)]"
        />
        <div className="relative">
          <p>In stock</p>
          <p className="mt-1 text-5xl font-bold">
            {res.stock} <span className="text-xl font-medium">{item.unit}s</span>
          </p>
        </div>
        <button
          onClick={() => setShowBuy(true)}
          className="absolute bottom-4 right-4 rounded-xl bg-porcelain px-4 py-2.5 font-medium text-ink shadow active:scale-[0.98]"
        >
          + Bought
        </button>
        {status.low && <p className="relative mt-auto w-fit rounded-lg bg-owes px-2 py-0.5 text-sm font-medium">Running low</p>}
      </div>
      <p className="text-sm text-quiet">{status.low ? `Time to buy. ${paceText}` : paceText}.</p>

      {res.uncovered > 0 && (
        <p className={noteBox}>
          {res.uncovered} {item.unit}s were eaten but no purchase covers them yet. Add the purchase and costs fix themselves.
        </p>
      )}

      {showBuy && (
        <Sheet title="New purchase" onClose={() => setShowBuy(false)}>
          <PurchaseForm
            data={data}
            onDone={async () => {
              setShowBuy(false);
              await reload();
            }}
          />
        </Sheet>
      )}

      {err && <p className={errorBox}>{err}</p>}

      <div className="divide-y divide-sand border-t border-sand">
        {sorted.map((m) => {
          const { amounts, usual } = quick.get(m.id)!;
          return (
            <div key={m.id} className="py-4">
              <div className="mb-3 flex items-baseline justify-between">
                <p className="text-lg font-medium">
                  {m.display_name}
                  {m.id === me.id && <span className="ml-2 text-base font-normal text-clay">you</span>}
                  {m.tag && <span className="ml-2 rounded-full bg-beige px-2 py-0.5 text-sm font-normal text-plum">{m.tag}</span>}
                </p>
                <p className="text-sm text-quiet">
                  {res.eaten[m.id] ?? 0} eaten · {money(res.cost[m.id] ?? 0, group.currency)}
                </p>
              </div>
              <div className="grid grid-cols-4 gap-2">
                {amounts.map((n) => (
                  <button
                    key={n}
                    onClick={() => setAsking({ member: m, qty: n })}
                    aria-label={`Add ${n} for ${m.display_name}${n === usual ? ", the usual" : ""}`}
                    className={`rounded-2xl py-3.5 text-lg font-semibold active:scale-95 ${
                      n === usual ? "bg-taupe/80" : "bg-beige"
                    }`}
                  >
                    +{n}
                  </button>
                ))}
                <button
                  onClick={() => setAsking({ member: m, qty: null })}
                  aria-label={`Add another amount for ${m.display_name}`}
                  className="rounded-2xl border border-taupe/70 py-3.5 font-medium active:scale-95"
                >
                  Other
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {asking && (
        <ConfirmLog
          key={asking.member.id}
          who={asking.member.id === me.id ? "yourself" : asking.member.display_name}
          unit={item.unit}
          stock={res.stock}
          start={asking.qty}
          onCancel={() => setAsking(null)}
          onAdd={(qty, day) => add(asking.member, qty, day)}
        />
      )}

      {undo && (
        <div role="status" className="fixed inset-x-4 bottom-24 z-10 mx-auto flex max-w-md items-center justify-between rounded-2xl bg-ink px-4 py-3 text-porcelain shadow-lg">
          <span>
            Logged {undo.text}
            {undo.line && <span className="block text-sm text-sand">{undo.line}</span>}
          </span>
          <button onClick={doUndo} className="font-semibold text-sand">
            Undo
          </button>
        </div>
      )}
    </div>
  );
}

function ConfirmLog({
  who,
  unit,
  stock,
  start,
  onCancel,
  onAdd,
}: {
  who: string;
  unit: string;
  stock: number;
  start: number | null;
  onCancel: () => void;
  onAdd: (qty: number, day: string) => Promise<string | null>;
}) {
  const [value, setValue] = useState(String(start ?? 1));
  const [busy, setBusy] = useState(false);
  const [day, setDay] = useState(today);
  const [err, setErr] = useState<string | null>(null);
  const qty = Number.parseInt(value, 10) || 0;
  const ok = qty >= 1 && qty <= MAX_LOG;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!ok || busy) return;
    setBusy(true);
    setErr(await onAdd(qty, day));
    setBusy(false);
  }

  return (
    <Sheet title={start === null ? `How many for ${who}?` : `Add ${units(qty, unit)} for ${who}?`} onClose={onCancel}>
      <form onSubmit={submit} className="space-y-4">
        <QtyStepper value={value} onChange={setValue} max={MAX_LOG} />
        <p className={`text-sm ${qty > stock ? "text-owes" : "text-quiet"}`}>
          {qty > stock
            ? `That is more than the ${stock} in stock. If someone bought more, add that purchase too.`
            : `${units(stock - qty, unit)} will be left.`}
        </p>
        <DayField label="Eaten on" value={day} onChange={setDay} />
        {err && <p className="text-sm text-owes">{err}</p>}
        <div className="grid grid-cols-2 gap-2">
          <button type="button" onClick={onCancel} className={`${btnGhost} py-3`}>
            Cancel
          </button>
          <button autoFocus disabled={!ok || busy} className={`${btnPrimary} py-3`}>
            {busy ? "Adding…" : ok ? `Yes, add ${qty}` : "Add"}
          </button>
        </div>
      </form>
    </Sheet>
  );
}

function PurchaseForm({ data, onDone }: { data: GroupData; onDone: () => Promise<void> }) {
  const { group, members, item, me, allPurchases } = data;
  const active = members.filter((m) => m.status === "active");
  const last = pricePoints(
    allPurchases.filter((p) => !p.deleted_at && !p.carried).map((p) => ({ id: p.id, qty: p.qty, amount: p.amount, at: p.purchased_at })),
  ).at(-1);
  const [qty, setQty] = useState(String(last?.qty ?? 30));
  const [amount, setAmount] = useState("");
  const [paidBy, setPaidBy] = useState(me.id);
  const [day, setDay] = useState(today);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const q = Number.parseInt(qty, 10);
  const a = toMinor(amount);
  const unit = a !== null && q > 0 ? a / q : null;
  const diff = unit !== null && last ? Math.round(unit - last.unit) : null;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!Number.isInteger(q) || q <= 0) return setErr("Enter how many were bought.");
    if (a === null) return setErr("Enter the total price.");
    setBusy(true);
    setErr(null);
    const { data: row, error } = await getSupabase()
      .from("purchases")
      .insert({ group_id: group.id, item_id: item.id, qty: q, amount: a, paid_by: paidBy, created_by: me.id, ...atDay("purchased_at", day) })
      .select("id")
      .single();
    setBusy(false);
    if (error) return setErr(error.message);
    announce("purchase", row.id);
    await onDone();
  }

  return (
    <form onSubmit={submit} className="space-y-4">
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
      <DayField label="Bought on" value={day} onChange={setDay} />
      {unit !== null && (
        <p className="text-sm text-quiet">
          = {money(Math.round(unit), group.currency)} per {item.unit}
          {diff !== null &&
            (diff === 0
              ? ", same as last time"
              : `, ${money(Math.abs(diff), group.currency)} ${diff > 0 ? "more" : "less"} than last time`)}
        </p>
      )}
      {err && <p className="text-sm text-owes">{err}</p>}
      <button disabled={busy} className={`${btnPrimary} w-full`}>
        Save purchase
      </button>
    </form>
  );
}
