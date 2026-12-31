"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { getSupabase } from "@/lib/supabase/client";
import { unitsLeft } from "@/lib/stock";
import type { AuditRow, Group, Item, LogRow, Member, PurchaseRow, ReactionRow } from "@/lib/types";
import LogTab from "./LogTab";
import BalancesTab from "./BalancesTab";
import HistoryTab from "./HistoryTab";
import MembersTab from "./MembersTab";
import Notifications from "./Notifications";
import PricesTab from "./PricesTab";

export type GroupData = {
  group: Group;
  members: Member[];
  item: Item;
  /** not settled yet: what stock and balances are made of */
  purchases: PurchaseRow[];
  logs: LogRow[];
  /** settled ones too, newest first: for prices, habits and history */
  allPurchases: PurchaseRow[];
  allLogs: LogRow[];
  reactions: ReactionRow[];
  audit: AuditRow[];
  me: Member;
};

const TABS = ["log", "balances", "prices", "history", "members"] as const;
type Tab = (typeof TABS)[number];
const RECENT_DAYS = 30;

/** ?tab=... from a notification or an app-icon shortcut; "buy" is the log tab with the purchase form open */
const askedTab = () => (typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("tab"));

/** unsettled rows plus recent settled ones, without doubles, newest first */
function merge<T extends { id: string; created_at: string }>(a: T[], b: T[]): T[] {
  return [...new Map([...a, ...b].map((x) => [x.id, x])).values()].sort((x, y) => (x.created_at < y.created_at ? 1 : -1));
}
type State =
  | { kind: "loading" }
  | { kind: "error"; msg: string }
  | { kind: "gone"; status: string }
  | { kind: "ok"; data: GroupData };

export default function GroupApp({ groupId }: { groupId: string }) {
  const [state, setState] = useState<State>({ kind: "loading" });
  const [tab, setTab] = useState<Tab>(() => TABS.find((t) => t === askedTab()) ?? "log");

  const load = useCallback(async () => {
    const sb = getSupabase();
    const {
      data: { user },
    } = await sb.auth.getUser();
    if (!user) return;
    const since = new Date(Date.now() - RECENT_DAYS * 86_400_000).toISOString();
    const [g, m, it, p, l, a, ap, al, re] = await Promise.all([
      sb.from("groups").select("id,name,currency").eq("id", groupId).maybeSingle(),
      sb.from("members").select("*").eq("group_id", groupId).order("created_at"),
      sb.from("items").select("*").eq("group_id", groupId).order("name"),
      sb.from("purchases").select("*").eq("group_id", groupId).is("settlement_id", null).order("purchased_at"),
      sb.from("logs").select("*").eq("group_id", groupId).is("settlement_id", null).order("eaten_at"),
      sb.from("audit_log").select("*").eq("group_id", groupId).order("id", { ascending: false }).limit(40),
      sb.from("purchases").select("*").eq("group_id", groupId).order("purchased_at", { ascending: false }).limit(500),
      sb.from("logs").select("*").eq("group_id", groupId).gte("eaten_at", since).order("eaten_at", { ascending: false }),
      sb.from("reactions").select("target_id,member_id,emoji").eq("group_id", groupId).gte("created_at", since),
    ]);
    const err = g.error ?? m.error ?? it.error ?? p.error ?? l.error ?? a.error ?? ap.error ?? al.error;
    if (err) return setState({ kind: "error", msg: err.message });
    if (!g.data) return setState({ kind: "error", msg: "Flat not found, or you don't have access." });

    const members = (m.data ?? []) as Member[];
    const me = members.find((x) => x.user_id === user.id);
    if (!me) return setState({ kind: "error", msg: "You're not part of this flat." });
    if (me.status !== "active") return setState({ kind: "gone", status: me.status });
    const item = (it.data ?? [])[0] as Item | undefined;
    if (!item) return setState({ kind: "error", msg: "This flat has no items yet." });

    const purchases = (p.data ?? []) as PurchaseRow[];
    const logs = (l.data ?? []) as LogRow[];
    localStorage.setItem("fairshare:last", groupId); // where app-icon shortcuts go
    const live = (x: { deleted_at: string | null }) => !x.deleted_at;
    // the number on the installed app's icon = stock left (Windows, macOS, iOS; elsewhere this does nothing)
    navigator.setAppBadge?.(unitsLeft(purchases.filter(live), logs.filter(live))).catch(() => {});

    setState({
      kind: "ok",
      data: {
        group: g.data as Group,
        members,
        item,
        purchases,
        logs,
        allPurchases: merge(purchases, (ap.data ?? []) as PurchaseRow[]),
        allLogs: merge(logs, (al.data ?? []) as LogRow[]),
        reactions: (re.data ?? []) as ReactionRow[], // extras: never block the page if they fail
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
    // its own channel, so a problem here can't stop stock updates
    const extra = sb
      .channel(`group-${groupId}-reactions`)
      .on("postgres_changes", { event: "*", schema: "public", table: "reactions", filter: `group_id=eq.${groupId}` }, load)
      .subscribe();
    const onVisible = () => document.visibilityState === "visible" && load();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      sb.removeChannel(ch);
      sb.removeChannel(extra);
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
    { id: "prices", label: "Prices" },
    { id: "history", label: "History" },
    { id: "members", label: "Members", badge: pendingCount },
  ];

  return (
    <main className="mx-auto max-w-md px-4 pb-24 pt-5">
      <header className="mb-4 flex flex-wrap items-center gap-3">
        <div className="mr-auto">
          <Link href="/" className="text-xs text-stone-500 underline">
            All flats
          </Link>
          <h1 className="text-xl font-bold tracking-tight">{data.group.name}</h1>
        </div>
        <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-medium text-amber-800">{data.me.display_name}</span>
        <Notifications userId={data.me.user_id!} />
      </header>

      {tab === "log" && <LogTab data={data} reload={load} startBuying={askedTab() === "buy"} />}
      {tab === "balances" && <BalancesTab data={data} reload={load} />}
      {tab === "prices" && <PricesTab data={data} />}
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
