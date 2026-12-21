"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { getSupabase } from "@/lib/supabase/client";
import type { AuditRow, Group, Item, LogRow, Member, PurchaseRow } from "@/lib/types";
import LogTab from "./LogTab";
import BalancesTab from "./BalancesTab";
import HistoryTab from "./HistoryTab";
import MembersTab from "./MembersTab";

export type GroupData = {
  group: Group;
  members: Member[];
  item: Item;
  purchases: PurchaseRow[];
  logs: LogRow[];
  audit: AuditRow[];
  me: Member;
};

type Tab = "log" | "balances" | "history" | "members";
type State =
  | { kind: "loading" }
  | { kind: "error"; msg: string }
  | { kind: "gone"; status: string }
  | { kind: "ok"; data: GroupData };

export default function GroupApp({ groupId }: { groupId: string }) {
  const [state, setState] = useState<State>({ kind: "loading" });
  const [tab, setTab] = useState<Tab>("log");

  const load = useCallback(async () => {
    const sb = getSupabase();
    const {
      data: { user },
    } = await sb.auth.getUser();
    if (!user) return;
    const [g, m, it, p, l, a] = await Promise.all([
      sb.from("groups").select("id,name,currency").eq("id", groupId).maybeSingle(),
      sb.from("members").select("*").eq("group_id", groupId).order("created_at"),
      sb.from("items").select("*").eq("group_id", groupId).order("name"),
      sb.from("purchases").select("*").eq("group_id", groupId).is("settlement_id", null).order("purchased_at"),
      sb.from("logs").select("*").eq("group_id", groupId).is("settlement_id", null).order("eaten_at"),
      sb.from("audit_log").select("*").eq("group_id", groupId).order("id", { ascending: false }).limit(40),
    ]);
    const err = g.error ?? m.error ?? it.error ?? p.error ?? l.error ?? a.error;
    if (err) return setState({ kind: "error", msg: err.message });
    if (!g.data) return setState({ kind: "error", msg: "Flat not found, or you don't have access." });

    const members = (m.data ?? []) as Member[];
    const me = members.find((x) => x.user_id === user.id);
    if (!me) return setState({ kind: "error", msg: "You're not part of this flat." });
    if (me.status !== "active") return setState({ kind: "gone", status: me.status });
    const item = (it.data ?? [])[0] as Item | undefined;
    if (!item) return setState({ kind: "error", msg: "This flat has no items yet." });

    setState({
      kind: "ok",
      data: {
        group: g.data as Group,
        members,
        item,
        purchases: (p.data ?? []) as PurchaseRow[],
        logs: (l.data ?? []) as LogRow[],
        audit: (a.data ?? []) as AuditRow[],
        me,
      },
    });
  }, [groupId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
    const sb = getSupabase();
    const ch = sb
      .channel(`group-${groupId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "logs", filter: `group_id=eq.${groupId}` }, load)
      .on("postgres_changes", { event: "*", schema: "public", table: "purchases", filter: `group_id=eq.${groupId}` }, load)
      .on("postgres_changes", { event: "*", schema: "public", table: "members", filter: `group_id=eq.${groupId}` }, load)
      .subscribe();
    const onVisible = () => document.visibilityState === "visible" && load();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      sb.removeChannel(ch);
    };
  }, [groupId, load]);

  const pendingCount = useMemo(
    () =>
      state.kind === "ok" && state.data.me.role === "head"
        ? state.data.members.filter((x) => x.status === "pending").length
        : 0,
    [state],
  );

  if (state.kind === "loading") return <Shell>Loading…</Shell>;
  if (state.kind === "error") return <Shell>{state.msg}</Shell>;
  if (state.kind === "gone") {
    return (
      <Shell>
        {state.status === "pending" && "Request sent. Waiting for the flat head to approve you."}
        {state.status === "rejected" && "The flat head declined your request."}
        {state.status === "left" && "You're no longer in this flat."}
        <button onClick={load} className="mt-4 block text-sm underline">
          Check again
        </button>
      </Shell>
    );
  }

  const { data } = state;
  const tabs: { id: Tab; label: string; badge?: number }[] = [
    { id: "log", label: "Log" },
    { id: "balances", label: "Balances" },
    { id: "history", label: "History" },
    { id: "members", label: "Members", badge: pendingCount },
  ];

  return (
    <main className="mx-auto max-w-md px-4 pb-24 pt-5">
      <header className="mb-4 flex items-center justify-between">
        <div>
          <Link href="/" className="text-xs text-stone-500 underline">
            All flats
          </Link>
          <h1 className="text-xl font-bold tracking-tight">{data.group.name}</h1>
        </div>
        <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-medium text-amber-800">{data.me.display_name}</span>
      </header>

      {tab === "log" && <LogTab data={data} reload={load} />}
      {tab === "balances" && <BalancesTab data={data} reload={load} />}
      {tab === "history" && <HistoryTab data={data} reload={load} />}
      {tab === "members" && <MembersTab data={data} reload={load} />}

      <nav className="fixed inset-x-0 bottom-0 border-t border-stone-200 bg-white/95 backdrop-blur dark:border-stone-800 dark:bg-stone-950/95">
        <div className="mx-auto flex max-w-md">
          {tabs.map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`relative flex-1 py-3 text-sm font-medium ${tab === t.id ? "text-amber-600" : "text-stone-500"}`}
            >
              {t.label}
              {!!t.badge && (
                <span className="absolute right-3 top-2 rounded-full bg-red-500 px-1.5 text-[10px] text-white">{t.badge}</span>
              )}
            </button>
          ))}
        </div>
      </nav>
    </main>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center px-6 text-center text-stone-600">
      <div>{children}</div>
      <Link href="/" className="mt-6 text-sm underline">
        Back to my flats
      </Link>
    </main>
  );
}
