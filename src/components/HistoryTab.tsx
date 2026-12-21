"use client";

import { useMemo, useState } from "react";
import { getSupabase } from "@/lib/supabase/client";
import { money, timeAgo, toMinor } from "@/lib/format";
import { btnGhost, card, label } from "./ui";
import type { GroupData } from "./GroupApp";

type Entry =
  | { kind: "log"; id: string; created_at: string; deleted: boolean; text: string; by: string; qty: number }
  | { kind: "purchase"; id: string; created_at: string; deleted: boolean; text: string; by: string; qty: number; amount: number };

export default function HistoryTab({ data, reload }: { data: GroupData; reload: () => Promise<void> }) {
  const { group, members, purchases, logs, audit } = data;
  const [err, setErr] = useState<string | null>(null);
  const cur = group.currency;
  const name = (id: unknown) => members.find((m) => m.id === id)?.display_name ?? "?";

  const entries = useMemo<Entry[]>(() => {
    const l: Entry[] = logs.map((x) => ({
      kind: "log",
      id: x.id,
      created_at: x.created_at,
      deleted: !!x.deleted_at,
      text: `${name(x.member_id)} ate ${x.qty}`,
      by: name(x.entered_by),
      qty: x.qty,
    }));
    const p: Entry[] = purchases.map((x) => ({
      kind: "purchase",
      id: x.id,
      created_at: x.created_at,
      deleted: !!x.deleted_at,
      text: `${name(x.paid_by)} bought ${x.qty} for ${money(x.amount, cur)}`,
      by: name(x.created_by),
      qty: x.qty,
      amount: x.amount,
    }));
    return [...l, ...p].sort((a, b) => (a.created_at < b.created_at ? 1 : -1)).slice(0, 80);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [logs, purchases, members]);

  async function setDeleted(e: Entry, deleted: boolean) {
    setErr(null);
    const { error } = await getSupabase()
      .from(e.kind === "log" ? "logs" : "purchases")
      .update({ deleted_at: deleted ? new Date().toISOString() : null })
      .eq("id", e.id);
    if (error) return setErr(error.message);
    await reload();
  }

  async function edit(e: Entry) {
    const q = window.prompt("Quantity", String(e.qty));
    if (q === null) return;
    const qty = Number.parseInt(q, 10);
    if (!Number.isInteger(qty) || qty <= 0) return setErr("Quantity must be a positive whole number.");
    const patch: Record<string, number> = { qty };
    if (e.kind === "purchase") {
      const a = window.prompt(`Total price (${cur})`, String(e.amount / 100));
      if (a === null) return;
      const minor = toMinor(a);
      if (minor === null) return setErr("Invalid price.");
      patch.amount = minor;
    }
    setErr(null);
    const { error } = await getSupabase()
      .from(e.kind === "log" ? "logs" : "purchases")
      .update(patch)
      .eq("id", e.id);
    if (error) return setErr(error.message);
    await reload();
  }

  const edits = audit.filter((a) => a.action !== "insert");
  const describe = (a: (typeof audit)[number]) => {
    const r = a.new_row ?? {};
    const what =
      a.table_name === "logs"
        ? `${name(r.member_id)} × ${r.qty}`
        : `purchase of ${r.qty} for ${money(Number(r.amount), cur)}`;
    return `${name(a.actor_member)} ${a.action === "delete" ? "undid" : a.action === "restore" ? "restored" : "edited"} ${what}`;
  };

  return (
    <div className="space-y-4">
      {err && <p className="rounded-lg bg-red-100 px-3 py-2 text-sm text-red-700">{err}</p>}
      <div className={`${card} space-y-1`}>
        <p className={label}>Entries this cycle</p>
        {entries.length === 0 && <p className="text-stone-500">Nothing yet.</p>}
        {entries.map((e) => (
          <div key={`${e.kind}-${e.id}`} className="flex items-center justify-between gap-2 border-t border-stone-100 py-2 first:border-0 dark:border-stone-800">
            <div className={e.deleted ? "opacity-50" : ""}>
              <p className={e.deleted ? "line-through" : ""}>{e.text}</p>
              <p className="text-xs text-stone-500">
                entered by {e.by} · {timeAgo(e.created_at)}
              </p>
            </div>
            <div className="flex shrink-0 gap-1">
              {!e.deleted && (
                <button onClick={() => edit(e)} className={btnGhost}>
                  Edit
                </button>
              )}
              <button onClick={() => setDeleted(e, !e.deleted)} className={btnGhost}>
                {e.deleted ? "Redo" : "Undo"}
              </button>
            </div>
          </div>
        ))}
      </div>

      <div className={card}>
        <p className={label}>Edit trail</p>
        {edits.length === 0 && <p className="mt-2 text-stone-500">No edits or undos.</p>}
        <ul className="mt-2 space-y-1 text-sm">
          {edits.slice(0, 20).map((a) => (
            <li key={a.id} className="text-stone-600 dark:text-stone-400">
              {describe(a)} <span className="text-xs text-stone-500">· {timeAgo(a.at)}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
