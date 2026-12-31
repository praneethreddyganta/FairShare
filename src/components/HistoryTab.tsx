"use client";

import { useMemo, useState } from "react";
import { getSupabase } from "@/lib/supabase/client";
import { money, timeAgo, toMinor } from "@/lib/format";
import { announce } from "@/lib/push";
import { btnGhost, btnPrimary, card, errorBox, heading, input, label } from "./ui";
import { SmileIcon } from "./icons";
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
  const [allEdits, setAllEdits] = useState(false);
  const [limit, setLimit] = useState(PAGE);
  const cur = group.currency;
  const name = (id: unknown) => members.find((m) => m.id === id)?.display_name ?? "?";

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
    `shrink-0 rounded-full px-3 py-1.5 text-sm font-medium ${on ? "bg-plum text-white" : "border border-taupe/70 bg-card"}`;

  return (
    <div className="space-y-5">
      {err && <p className={errorBox}>{err}</p>}

      <div className="-mx-5 flex gap-2 overflow-x-auto px-5 pb-1">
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
        <div className={`${card} text-quiet`}>{day ? `Nothing on ${dayName(day)}.` : "Nothing logged yet."}</div>
      )}

      {[...groups].map(([key, list]) => (
        <section key={key}>
          <div className="flex items-baseline justify-between">
            <h2 className={heading}>{dayName(key)}</h2>
            <p className="text-sm text-quiet">{ateOn(key)} eaten</p>
          </div>
          <ul className="divide-y divide-sand border-b border-sand">
            {list.map((e) => {
              const id = `${e.kind}-${e.id}`;
              const counts = EMOJI.map((x) => ({ x, by: reactions.filter((r) => r.target_id === e.id && r.emoji === x).map((r) => r.member_id) }));
              const shown = open === id ? counts : counts.filter((c) => c.by.length > 0);
              return (
                <li key={id} className="py-3">
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => setOpen(open === id ? null : id)}
                      aria-expanded={open === id}
                      className={`min-w-0 flex-1 text-left ${e.deleted ? "opacity-50" : ""}`}
                    >
                      <span className={`block ${e.kind === "purchase" ? "font-medium" : ""} ${e.deleted ? "line-through" : ""}`}>
                        {e.carried
                          ? `${e.qty} carried over, paid by ${name(e.memberId)}`
                          : e.kind === "log"
                            ? `${name(e.memberId)} ate ${e.qty}`
                            : `${name(e.memberId)} bought ${e.qty} for ${money(e.amount ?? 0, cur)}`}
                      </span>
                      <span className="block text-xs text-quiet">
                        entered by {name(e.byId)}{" "}
                        <span className="whitespace-nowrap">
                          · {new Date(e.at).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}
                          {e.settled && " · settled"}
                          <SmileIcon className="ml-1.5 inline h-4 w-4" />
                          <span className="sr-only">React</span>
                        </span>
                      </span>
                    </button>
                    {!e.settled && !e.deleted && (
                      <button onClick={() => setEditing(e)} className={btnGhost}>
                        Edit
                      </button>
                    )}
                    {!e.settled && (
                      <button
                        onClick={async () => setErr(await patch(e, { deleted_at: e.deleted ? null : new Date().toISOString() }))}
                        className={btnGhost}
                      >
                        {e.deleted ? "Redo" : "Undo"}
                      </button>
                    )}
                  </div>
                  {shown.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {shown.map(({ x, by }) => (
                        <button
                          key={x}
                          onClick={() => react(e, x)}
                          aria-pressed={by.includes(me.id)}
                          aria-label={`React ${x}`}
                          title={by.map(name).join(", ")}
                          className={`rounded-full px-2.5 py-1 active:scale-110 ${open === id ? "text-lg" : "text-sm"} ${by.includes(me.id) ? "bg-plum/25" : "bg-beige"}`}
                        >
                          {x}
                          {by.length > 0 && <span className="ml-1 text-xs">{by.length}</span>}
                        </button>
                      ))}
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
        <section className="rounded-2xl bg-sand/60 p-4">
          <h2 className={heading}>Edit trail</h2>
          <ul className="mt-2 divide-y divide-taupe/50 text-sm">
            {edits.slice(0, allEdits ? 20 : 4).map((a) => (
              <li key={a.id} className="py-2">
                {describe(a)} <span className="text-quiet">· {timeAgo(a.at)}</span>
              </li>
            ))}
          </ul>
          {edits.length > 4 && !allEdits && (
            <button onClick={() => setAllEdits(true)} className="mt-1 text-sm underline underline-offset-4">
              Show more
            </button>
          )}
        </section>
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
        <h2 className="font-medium">Eaten each day</h2>
        <p aria-live="polite" className="text-sm text-quiet">
          {shown ? `${dayName(shown.key)}: ${shown.qty}` : `${total} ${unit}s in ${bars.length} days`}
        </p>
      </div>
      <div className="mt-3 flex h-28 items-stretch gap-0.5 border-b border-sand">
        {bars.map((b, i) => (
          <button
            key={b.key}
            onClick={() => onPick(b.key)}
            aria-pressed={picked === b.key}
            aria-label={`${dayName(b.key)}: ${b.qty} ${unit}s`}
            title={`${dayName(b.key)}: ${b.qty}`}
            className="group flex flex-1 flex-col items-center justify-end"
          >
            {b.qty > 0 && (picked === b.key || (!picked && i === top)) && <span className="text-xs text-quiet">{b.qty}</span>}
            <span
              style={{ height: `${(b.qty / max) * 80}%` }}
              className={`w-full max-w-6 rounded-t bg-plum transition-[height,opacity] group-hover:opacity-80 ${
                picked && picked !== b.key ? "opacity-40" : ""
              }`}
            />
          </button>
        ))}
      </div>
      <div className="mt-1 flex justify-between text-xs text-quiet">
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
        {err && <p className="text-sm text-owes">{err}</p>}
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
