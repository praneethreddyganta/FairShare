"use client";

import { useRef, useState } from "react";
import { getSupabase } from "@/lib/supabase/client";
import { onDuty, turnOrder } from "@/lib/duties";
import { announce } from "@/lib/push";
import type { Duty, Ticket } from "@/lib/types";
import DayField, { today } from "./DayField";
import Sheet, { ConfirmSheet } from "./Sheet";
import { btnGhost, btnPrimary, card, errorBox, heading, input, label } from "./ui";
import type { GroupData } from "./GroupApp";

const IDEAS = ["Cooking", "Helping", "Cleaning", "Washing dishes"];
const MODES: { key: Duty["mode"]; name: string }[] = [
  { key: "weekly", name: "Rotates every week" },
  { key: "daily", name: "Rotates every day" },
  { key: "fixed", name: "Fixed until changed" },
];
const dayText = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short" });

type Open = { kind: "edit"; duty: Duty | null } | { kind: "ticket"; duty: Duty } | { kind: "delete"; duty: Duty };

export default function DutiesTab({ data, reload }: { data: GroupData; reload: () => Promise<void> }) {
  const { group, members, me, duties, tickets } = data;
  const isHead = me.role === "head";
  const active = members.filter((m) => m.status === "active");
  const ids = new Set(active.map((m) => m.id));
  const nameOf = (id: string | null) => (id === me.id ? "You" : (members.find((m) => m.id === id)?.display_name ?? "Nobody"));
  const [open, setOpen] = useState<Open | null>(null);
  const [err, setErr] = useState<string | null>(null);

  async function done(error: { message: string } | null) {
    if (error) return setErr(error.message);
    setErr(null);
    setOpen(null);
    await reload();
  }

  function show(next: Open) {
    setErr(null);
    setOpen(next);
  }

  const openTickets = tickets.filter((t) => !t.closed_at);
  const closed = tickets.filter((t) => t.closed_at).slice(0, 10);

  const row = (t: Ticket) => (
    <li key={t.id} className="flex items-start justify-between gap-2 py-3">
      <div className="min-w-0">
        <p className={`font-medium ${t.closed_at ? "text-quiet line-through" : ""}`}>
          {t.duty_name}: {nameOf(t.member_id)}
        </p>
        <p className="text-sm text-quiet">
          {dayText(t.day)}, raised by {t.raised_by === me.id ? "you" : nameOf(t.raised_by)}
        </p>
        {t.note && <p className="mt-0.5 break-words text-sm">{t.note}</p>}
      </div>
      {!t.closed_at && (isHead || t.raised_by === me.id) && (
        <button
          className={btnGhost}
          onClick={async () => done((await getSupabase().from("tickets").update({ closed_at: new Date().toISOString() }).eq("id", t.id)).error)}
        >
          Close
        </button>
      )}
    </li>
  );

  return (
    <div className="space-y-6">
      {err && !open && <p className={errorBox}>{err}</p>}
      {data.dutiesError && <p className={errorBox}>Could not load duties: {data.dutiesError}</p>}

      <section>
        <h2 className={heading}>Duties today</h2>
        {!duties.length && (
          <p className="mt-2 text-sm text-quiet">{isHead ? "Add the first duty, like cooking or cleaning." : "The flat head has not added any duties yet."}</p>
        )}
        <div className="mt-3 space-y-3">
          {duties.map((d) => {
            const who = onDuty(d, today(), ids);
            return (
              <div key={d.id} className={`${card} ${who === me.id ? "border-plum" : ""}`}>
                <div className="flex items-baseline justify-between gap-2">
                  <p className="font-medium">{d.name}</p>
                  <p className="text-sm text-quiet">{MODES.find((m) => m.key === d.mode)!.name}</p>
                </div>
                <p className="mt-1 text-lg">{nameOf(who)}</p>
                <div className="mt-2 flex gap-2">
                  <button className={btnGhost} onClick={() => show({ kind: "ticket", duty: d })}>
                    Not done? Raise a ticket
                  </button>
                  {isHead && (
                    <button className={btnGhost} onClick={() => show({ kind: "edit", duty: d })}>
                      Edit
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
        {isHead && (
          <button className={`${btnPrimary} mt-3 w-full`} onClick={() => show({ kind: "edit", duty: null })}>
            Add a duty
          </button>
        )}
      </section>

      <section>
        <h2 className={heading}>Tickets</h2>
        {openTickets.length ? (
          <ul className={`${card} mt-3 divide-y divide-sand py-1`}>{openTickets.map(row)}</ul>
        ) : (
          <p className="mt-2 text-sm text-quiet">No open tickets.</p>
        )}
        {closed.length > 0 && (
          <details className="mt-3">
            <summary className="cursor-pointer text-sm text-quiet">Closed tickets</summary>
            <ul className={`${card} mt-2 divide-y divide-sand py-1`}>{closed.map(row)}</ul>
          </details>
        )}
      </section>

      {open?.kind === "edit" && (
        <Sheet title={open.duty ? "Edit duty" : "Add a duty"} onClose={() => setOpen(null)}>
          <DutyForm
            duty={open.duty}
            people={active}
            problem={err}
            onSave={async (values) => {
              const table = getSupabase().from("duties");
              const q = open.duty ? table.update(values).eq("id", open.duty.id) : table.insert({ group_id: group.id, ...values });
              await done((await q).error);
            }}
          />
          {open.duty && (
            <button className="w-full py-1 text-sm text-owes underline underline-offset-4" onClick={() => show({ kind: "delete", duty: open.duty! })}>
              Delete this duty
            </button>
          )}
        </Sheet>
      )}

      {open?.kind === "delete" && (
        <ConfirmSheet
          title={`Delete ${open.duty.name}?`}
          text="Its tickets stay."
          action="Delete"
          onConfirm={async () => done((await getSupabase().from("duties").delete().eq("id", open.duty.id)).error)}
          onClose={() => setOpen(null)}
        />
      )}

      {open?.kind === "ticket" && (
        <Sheet title={`${open.duty.name} not done`} onClose={() => setOpen(null)}>
          <TicketForm
            duty={open.duty}
            people={active}
            ids={ids}
            problem={err}
            onSave={async (values) => {
              const { data: saved, error } = await getSupabase()
                .from("tickets")
                .insert({ group_id: group.id, duty_name: open.duty.name, raised_by: me.id, ...values })
                .select("id")
                .single();
              if (saved) announce("ticket", saved.id);
              await done(error);
            }}
          />
        </Sheet>
      )}
    </div>
  );
}

type People = GroupData["members"];

function DutyForm({
  duty,
  people,
  problem,
  onSave,
}: {
  duty: Duty | null;
  people: People;
  problem: string | null;
  onSave: (v: Pick<Duty, "name" | "mode" | "member_ids" | "start_on">) => Promise<void>;
}) {
  const ids = people.map((m) => m.id);
  const [name, setName] = useState(duty?.name ?? "");
  const [mode, setMode] = useState<Duty["mode"]>(duty?.mode ?? "weekly");
  const [first, setFirst] = useState((duty && onDuty(duty, today(), new Set(ids))) ?? ids[0]);
  const [chosen, setChosen] = useState(() => new Set(duty?.member_ids ?? ids));
  const [busy, setBusy] = useState(false);
  const [other, setOther] = useState(false);
  const nameBox = useRef<HTMLInputElement>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    const order = mode === "fixed" ? [first] : turnOrder(ids, chosen, first);
    // a rename must not restart the turns, or earlier days would name the wrong person
    const sameTurns =
      duty && duty.mode === mode && onDuty(duty, today(), new Set(ids)) === first && [...duty.member_ids].sort().join() === [...order].sort().join();
    await onSave({ name: name.trim(), mode, ...(sameTurns ? { start_on: duty.start_on, member_ids: duty.member_ids } : { start_on: today(), member_ids: order }) });
    setBusy(false);
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <input ref={nameBox} aria-label="Duty name" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} placeholder={other ? "Which work? Like laundry or cutting vegetables" : "Task name"} className={`${input} w-full`} />
      <div className="flex flex-wrap gap-2">
        {IDEAS.map((idea) => (
          <button key={idea} type="button" onClick={() => {
            setName(idea);
            setOther(false);
          }} className={btnGhost}>
            {idea}
          </button>
        ))}
        <button
          type="button"
          onClick={() => {
            setName("");
            setOther(true);
            nameBox.current?.focus();
          }}
          className={btnGhost}
        >
          Other work
        </button>
      </div>
      <label className="block space-y-1">
        <span className={label}>How it is shared</span>
        <select value={mode} onChange={(e) => setMode(e.target.value as Duty["mode"])} className={`${input} w-full`}>
          {MODES.map((m) => (
            <option key={m.key} value={m.key}>
              {m.name}
            </option>
          ))}
        </select>
      </label>
      <label className="block space-y-1">
        <span className={label}>{mode === "fixed" ? "Who does it" : "Whose turn is it now"}</span>
        <select value={first} onChange={(e) => setFirst(e.target.value)} className={`${input} w-full`}>
          {people.map((m) => (
            <option key={m.id} value={m.id}>
              {m.display_name}
            </option>
          ))}
        </select>
      </label>
      {mode !== "fixed" && (
        <fieldset>
          <legend className={label}>Who takes turns</legend>
          {people.map((m) => (
            <label key={m.id} className="flex items-center gap-3 py-1.5">
              <input
                type="checkbox"
                checked={chosen.has(m.id) || m.id === first}
                disabled={m.id === first}
                onChange={(e) => {
                  const next = new Set(chosen);
                  if (e.target.checked) next.add(m.id);
                  else next.delete(m.id);
                  setChosen(next);
                }}
                className="h-5 w-5 accent-plum"
              />
              {m.display_name}
            </label>
          ))}
        </fieldset>
      )}
      {problem && <p className="text-sm text-owes">{problem}</p>}
      <button disabled={busy || !name.trim()} className={`${btnPrimary} w-full`}>
        Save
      </button>
    </form>
  );
}

function TicketForm({
  duty,
  people,
  ids,
  problem,
  onSave,
}: {
  duty: Duty;
  people: People;
  ids: Set<string>;
  problem: string | null;
  onSave: (v: { member_id: string; day: string; note: string | null }) => Promise<void>;
}) {
  const [day, setDay] = useState(today);
  const [who, setWho] = useState<string | null>(null); // null = whoever's turn it was that day
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const member = who ?? onDuty(duty, day, ids) ?? people[0].id;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    await onSave({ member_id: member, day, note: note.trim() || null });
    setBusy(false);
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <DayField label="Which day" value={day} onChange={setDay} />
      <label className="block space-y-1">
        <span className={label}>Who did not do it</span>
        <select value={member} onChange={(e) => setWho(e.target.value)} className={`${input} w-full`}>
          {people.map((m) => (
            <option key={m.id} value={m.id}>
              {m.display_name}
            </option>
          ))}
        </select>
      </label>
      <input aria-label="Note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} placeholder="Note (optional)" className={`${input} w-full`} />
      {problem && <p className="text-sm text-owes">{problem}</p>}
      <button disabled={busy} className={`${btnPrimary} w-full`}>
        Raise ticket
      </button>
    </form>
  );
}
