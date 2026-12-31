"use client";

import { useMemo, useState } from "react";
import { getSupabase } from "@/lib/supabase/client";
import { money, timeAgo, toMinor } from "@/lib/format";
import { announce } from "@/lib/push";
import { btnGhost, btnPrimary, card, input, label } from "./ui";
import QtyStepper from "./QtyStepper";
import Sheet from "./Sheet";
import type { GroupData } from "./GroupApp";

type Entry = {
  kind: "log" | "purchase";
  id: string;
  memberId: string; // who ate or paid
  byId: string; // who typed it in
  at: string;
  qty: number;
  amount: number | null;
  deleted: boolean;
  settled: boolean;
  carried: boolean;
};

const EMOJI = ["👍", "😂", "😮", "🔥", "💪"];
const CHART_DAYS = 14;
const PAGE = 30;
const AVATARS = ["bg-amber-200", "bg-sky-200", "bg-emerald-200", "bg-rose-200", "bg-violet-200", "bg-lime-200"];

/** local calendar day, sorts as text */
const dayKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const daysAgo = (n: number) => {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - n);
};
const dayName = (key: string) => {
  if (key === dayKey(daysAgo(0))) return "Today";
  if (key === dayKey(daysAgo(1))) return "Yesterday";
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "short" });
};

export default function HistoryTab({ data, reload }: { data: GroupData; reload: () => Promise<void> }) {
  const { group, members, item, allPurchases, allLogs, reactions, audit, me } = data;
  const [err, setErr] = useState<string | null>(null);
  const [who, setWho] = useState<string | null>(null);
  const [day, setDay] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [editing, setEditing] = useState<Entry | null>(null);
  const [limit, setLimit] = useState(PAGE);
  const cur = group.currency;
  const name = (id: unknown) => members.find((m) => m.id === id)?.display_name ?? "?";
  const color = (id: string) => AVATARS[members.findIndex((m) => m.id === id) % AVATARS.length];

  const entries = useMemo<Entry[]>(() => {
    const l: Entry[] = allLogs.map((x) => ({
      kind: "log",
      id: x.id,
      memberId: x.member_id,
      byId: x.entered_by,
      at: x.eaten_at,
      qty: x.qty,
      amount: null,
      deleted: !!x.deleted_at,
      settled: !!x.settlement_id,
      carried: false,
    }));
    const p: Entry[] = allPurchases.map((x) => ({
      kind: "purchase",
      id: x.id,
      memberId: x.paid_by,
      byId: x.created_by,
      at: x.carried ? x.created_at : x.purchased_at,
      qty: x.qty,
      amount: x.amount,
      deleted: !!x.deleted_at,
      settled: !!x.settlement_id,
      carried: !!x.carried,
    }));
    return [...l, ...p].sort((a, b) => (a.at < b.at ? 1 : -1));
  }, [allLogs, allPurchases]);

  const byPerson = entries.filter((e) => !who || e.memberId === who);
  const bars = Array.from({ length: CHART_DAYS }, (_, i) => dayKey(daysAgo(CHART_DAYS - 1 - i))).map((key) => ({
    key,
    qty: byPerson.reduce((s, e) => (e.kind === "log" && !e.deleted && dayKey(new Date(e.at)) === key ? s + e.qty : s), 0),
  }));
  const visible = byPerson.filter((e) => !day || dayKey(new Date(e.at)) === day);
  const groups = new Map<string, Entry[]>();
  for (const e of visible.slice(0, limit)) {
    const key = dayKey(new Date(e.at));
    groups.set(key, [...(groups.get(key) ?? []), e]);
  }
  const ateOn = (key: string) =>
    visible.reduce((s, e) => (e.kind === "log" && !e.deleted && dayKey(new Date(e.at)) === key ? s + e.qty : s), 0);

  async function patch(e: Entry, change: Record<string, unknown>): Promise<string | null> {
    // a settled entry is closed: changing it would not move the money that was already paid
    const { data: rows, error } = await getSupabase()
      .from(e.kind === "log" ? "logs" : "purchases")
      .update(change)
      .eq("id", e.id)
      .is("settlement_id", null)
      .select("id");
    if (!error && rows.length > 0) announce(e.kind, e.id); // stock moved, so it may be low now
    await reload();
    return error ? error.message : rows.length === 0 ? "This entry was just settled, so it can't change any more." : null;
  }

  async function react(e: Entry, emoji: string) {
    setErr(null);
    const mine = reactions.some((r) => r.target_id === e.id && r.member_id === me.id && r.emoji === emoji);
    const row = { group_id: group.id, target_id: e.id, member_id: me.id, emoji };
    const table = getSupabase().from("reactions");
    const { error } = mine ? await table.delete().match(row) : await table.insert(row);
    if (error && error.code !== "23505") return setErr(error.message);
    await reload();
  }

  const edits = audit.filter((a) => a.action === "delete" || a.action === "restore" || changed(a));
  const describe = (a: (typeof audit)[number]) => {
    const r = a.new_row ?? {};
    const what =
      a.table_name === "logs" ? `${name(r.member_id)} × ${r.qty}` : `purchase of ${r.qty} for ${money(Number(r.amount), cur)}`;
    return `${name(a.actor_member)} ${a.action === "delete" ? "undid" : a.action === "restore" ? "restored" : "edited"} ${what}`;
  };

  const chip = (on: boolean) =>
    `shrink-0 rounded-full px-3 py-1.5 text-sm font-medium ${on ? "bg-amber-500 text-stone-900" : "border border-stone-300 dark:border-stone-700"}`;

  return (
    <div className="space-y-4">
      {err && <p className="rounded-lg bg-red-100 px-3 py-2 text-sm text-red-700">{err}</p>}

      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
        <button aria-pressed={!who} onClick={() => setWho(null)} className={chip(!who)}>
          Everyone
        </button>
        {members
          .filter((m) => m.status === "active")
          .map((m) => (
            <button key={m.id} aria-pressed={who === m.id} onClick={() => setWho(who === m.id ? null : m.id)} className={chip(who === m.id)}>
              {m.display_name}
            </button>
          ))}
      </div>

      <DayBars bars={bars} unit={item.unit} picked={day} onPick={(k) => setDay(day === k ? null : k)} />

      {visible.length === 0 && (
        <div className={`${card} text-stone-500`}>{day ? `Nothing on ${dayName(day)}.` : "Nothing logged yet."}</div>
      )}

      {[...groups].map(([key, list]) => (
        <section key={key} className={card}>
          <div className="flex items-baseline justify-between">
            <h2 className="font-semibold">{dayName(key)}</h2>
            <p className="text-sm text-stone-500">{ateOn(key)} eaten</p>
          </div>
          <ul className="mt-2">
            {list.map((e) => {
              const id = `${e.kind}-${e.id}`;
              const counts = EMOJI.map((x) => ({ x, by: reactions.filter((r) => r.target_id === e.id && r.emoji === x).map((r) => r.member_id) }));
              const some = counts.filter((c) => c.by.length > 0);
              return (
                <li key={id} className="border-t border-stone-100 py-2 first:border-0 dark:border-stone-800">
                  <button
                    onClick={() => setOpen(open === id ? null : id)}
                    aria-expanded={open === id}
                    className={`flex w-full items-center gap-3 text-left ${e.deleted ? "opacity-50" : ""}`}
                  >
                    <span aria-hidden className={`grid h-9 w-9 shrink-0 place-items-center rounded-full text-sm font-bold text-stone-900 ${color(e.memberId)}`}>
                      {name(e.memberId).slice(0, 1).toUpperCase()}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className={`block ${e.deleted ? "line-through" : ""}`}>
                        {e.carried
                          ? `${e.qty} carried over, paid by ${name(e.memberId)}`
                          : e.kind === "log"
                            ? `${name(e.memberId)} ate ${e.qty}`
                            : `${name(e.memberId)} bought ${e.qty} for ${money(e.amount ?? 0, cur)}`}
                      </span>
                      <span className="block text-xs text-stone-500">
                        {new Date(e.at).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}
                        {e.byId !== e.memberId && ` · entered by ${name(e.byId)}`}
                        {e.settled && " · settled"}
                      </span>
                    </span>
                    <span aria-hidden className={`text-lg font-bold ${e.kind === "purchase" ? "text-green-700 dark:text-green-400" : "text-stone-500"}`}>
                      {e.kind === "purchase" ? "+" : "−"}
                      {e.qty}
                    </span>
                  </button>

                  {some.length > 0 && open !== id && (
                    <div className="ml-12 mt-1 flex flex-wrap gap-1">
                      {some.map(({ x, by }) => (
                        <button
                          key={x}
                          onClick={() => react(e, x)}
                          title={by.map(name).join(", ")}
                          aria-label={`${x} from ${by.map(name).join(", ")}`}
                          className={`rounded-full px-2 py-0.5 text-sm ${by.includes(me.id) ? "bg-amber-200 text-stone-900" : "bg-stone-100 dark:bg-stone-800"}`}
                        >
                          {x} {by.length}
                        </button>
                      ))}
                    </div>
                  )}

                  {open === id && (
                    <div className="ml-12 mt-2 space-y-2">
                      <div className="flex gap-1">
                        {counts.map(({ x, by }) => (
                          <button
                            key={x}
                            onClick={() => react(e, x)}
                            aria-pressed={by.includes(me.id)}
                            aria-label={`React ${x}`}
                            className={`rounded-full px-2.5 py-1.5 text-lg active:scale-125 ${by.includes(me.id) ? "bg-amber-200 text-stone-900" : "bg-stone-100 dark:bg-stone-800"}`}
                          >
                            {x}
                            {by.length > 0 && <span className="ml-1 text-xs">{by.length}</span>}
                          </button>
                        ))}
                      </div>
                      {!e.settled && (
                        <div className="flex gap-2">
                          {!e.deleted && (
                            <button onClick={() => setEditing(e)} className={btnGhost}>
                              Edit
                            </button>
                          )}
                          <button
                            onClick={async () => setErr(await patch(e, { deleted_at: e.deleted ? null : new Date().toISOString() }))}
                            className={btnGhost}
                          >
                            {e.deleted ? "Redo" : "Undo"}
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ))}

      {visible.length > limit && (
        <button onClick={() => setLimit(limit + PAGE)} className={`${btnGhost} w-full`}>
          Show older
        </button>
      )}

      {edits.length > 0 && (
        <details className={card}>
          <summary className={`${label} cursor-pointer`}>Edit trail</summary>
          <ul className="mt-2 space-y-1 text-sm">
            {edits.slice(0, 20).map((a) => (
              <li key={a.id} className="text-stone-600 dark:text-stone-400">
                {describe(a)} <span className="text-xs text-stone-500">· {timeAgo(a.at)}</span>
              </li>
            ))}
          </ul>
        </details>
      )}

      {editing && (
        <EditSheet
          entry={editing}
          cur={cur}
          onClose={() => setEditing(null)}
          onSave={async (change) => {
            const problem = await patch(editing, change);
            if (!problem) setEditing(null);
            return problem;
          }}
        />
      )}
    </div>
  );
}

/** settling up also updates rows; only a new quantity or price is an edit */
function changed(a: GroupData["audit"][number]): boolean {
  return a.action === "update" && (a.old_row?.qty !== a.new_row?.qty || a.old_row?.amount !== a.new_row?.amount);
}

function DayBars({
  bars,
  unit,
  picked,
  onPick,
}: {
  bars: { key: string; qty: number }[];
  unit: string;
  picked: string | null;
  onPick: (key: string) => void;
}) {
  const max = Math.max(1, ...bars.map((b) => b.qty));
  const total = bars.reduce((s, b) => s + b.qty, 0);
  const shown = bars.find((b) => b.key === picked);
  const top = bars.findIndex((b) => b.qty === max);
  return (
    <div className={card}>
      <div className="flex items-baseline justify-between">
        <p className={label}>Eaten each day</p>
        <p aria-live="polite" className="text-sm text-stone-500">
          {shown ? `${dayName(shown.key)}: ${shown.qty}` : `${total} ${unit}s in ${bars.length} days`}
        </p>
      </div>
      <div className="mt-3 flex h-28 items-stretch gap-0.5 border-b border-stone-200 dark:border-stone-700">
        {bars.map((b, i) => (
          <button
            key={b.key}
            onClick={() => onPick(b.key)}
            aria-pressed={picked === b.key}
            aria-label={`${dayName(b.key)}: ${b.qty} ${unit}s`}
            title={`${dayName(b.key)}: ${b.qty}`}
            className="group flex flex-1 flex-col items-center justify-end"
          >
            {b.qty > 0 && (picked === b.key || (!picked && i === top)) && <span className="text-xs text-stone-500">{b.qty}</span>}
            <span
              style={{ height: `${(b.qty / max) * 80}%` }}
              className={`w-full max-w-6 rounded-t bg-amber-700 transition-[height,opacity] group-hover:opacity-80 dark:bg-amber-600 ${
                picked && picked !== b.key ? "opacity-40" : ""
              }`}
            />
          </button>
        ))}
      </div>
      <div className="mt-1 flex justify-between text-xs text-stone-500">
        <span>{dayName(bars[0].key)}</span>
        <span>Today</span>
      </div>
    </div>
  );
}

function EditSheet({
  entry,
  cur,
  onClose,
  onSave,
}: {
  entry: Entry;
  cur: string;
  onClose: () => void;
  onSave: (change: Record<string, number>) => Promise<string | null>;
}) {
  const [value, setValue] = useState(String(entry.qty));
  const [price, setPrice] = useState(String((entry.amount ?? 0) / 100));
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const max = entry.kind === "log" ? 1000 : 10000; // same limits as the tables

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const qty = Number.parseInt(value, 10);
    if (!(qty >= 1 && qty <= max)) return setErr(`Enter a number from 1 to ${max}.`);
    const change: Record<string, number> = { qty };
    if (entry.kind === "purchase") {
      const minor = toMinor(price);
      if (minor === null) return setErr("Enter the total price.");
      change.amount = minor;
    }
    setBusy(true);
    setErr(await onSave(change));
    setBusy(false);
  }

  return (
    <Sheet title={entry.kind === "log" ? "Change amount" : "Change purchase"} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <QtyStepper value={value} onChange={setValue} max={max} />
        {entry.kind === "purchase" && (
          <label className="block space-y-1">
            <span className={label}>Total ({cur})</span>
            <input value={price} onChange={(e) => setPrice(e.target.value)} inputMode="decimal" className={`${input} w-full`} />
          </label>
        )}
        {err && <p className="text-sm text-red-600">{err}</p>}
        <div className="grid grid-cols-2 gap-2">
          <button type="button" onClick={onClose} className={`${btnGhost} py-3`}>
            Cancel
          </button>
          <button disabled={busy} className={`${btnPrimary} py-3`}>
            Save
          </button>
        </div>
      </form>
    </Sheet>
  );
}
