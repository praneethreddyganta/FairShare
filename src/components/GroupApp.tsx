"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { getSupabase } from "@/lib/supabase/client";
import type { Meme } from "@/lib/memes";
import { unitsLeft } from "@/lib/stock";
import type { AuditRow, Duty, Ticket, Group, Item, LogRow, Member, PurchaseRow, ReactionRow } from "@/lib/types";
import LogTab from "./LogTab";
import BalancesTab from "./BalancesTab";
import HistoryTab from "./HistoryTab";
import MembersTab from "./MembersTab";
import RowButton from "./RowButton";
import Sheet from "./Sheet";
import { BackIcon, BellIcon, ClockIcon, DutyIcon, EggIcon, HomeIcon, MoreIcon, PeopleIcon, ScalesIcon, TagIcon } from "./icons";
import Notifications from "./Notifications";
import Memes from "./Memes";
import DutiesTab from "./DutiesTab";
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
  meme: Meme;
  duties: Duty[];
  tickets: Ticket[];
  dutiesError: string | null;
};

const TABS = ["log", "balances", "prices", "history", "duties", "members"] as const;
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
  const router = useRouter();
  const [sheet, setSheet] = useState<"menu" | "notifications" | "memes" | null>(null);
  const [state, setState] = useState<State>({ kind: "loading" });
  const [tab, setTab] = useState<Tab>(() => TABS.find((t) => t === askedTab()) ?? "log");

  const load = useCallback(async () => {
    const sb = getSupabase();
    const {
      data: { user },
    } = await sb.auth.getUser();
    if (!user) return;
    const since = new Date(Date.now() - RECENT_DAYS * 86_400_000).toISOString();
    const [g, m, it, p, l, a, ap, al, re, pr, du, tk] = await Promise.all([
      sb.from("groups").select("id,name,currency").eq("id", groupId).maybeSingle(),
      sb.from("members").select("*").eq("group_id", groupId).order("created_at"),
      sb.from("items").select("*").eq("group_id", groupId).order("name"),
      sb.from("purchases").select("*").eq("group_id", groupId).is("settlement_id", null).order("purchased_at"),
      sb.from("logs").select("*").eq("group_id", groupId).is("settlement_id", null).order("eaten_at"),
      sb.from("audit_log").select("*").eq("group_id", groupId).order("id", { ascending: false }).limit(40),
      sb.from("purchases").select("*").eq("group_id", groupId).order("purchased_at", { ascending: false }).limit(500),
      sb.from("logs").select("*").eq("group_id", groupId).gte("eaten_at", since).order("eaten_at", { ascending: false }),
      sb.from("reactions").select("target_id,member_id,emoji").eq("group_id", groupId).gte("created_at", since),
      sb.from("notification_prefs").select("meme").maybeSingle(),
      sb.from("duties").select("*").eq("group_id", groupId).order("created_at"),
      sb.from("tickets").select("*").eq("group_id", groupId).order("created_at", { ascending: false }).limit(50),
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
        meme: (pr.data?.meme ?? "off") as Meme,
        duties: (du.data ?? []) as Duty[],
        tickets: (tk.data ?? []) as Ticket[],
        dutiesError: (du.error ?? tk.error)?.message ?? null,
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
    const chores = sb.channel(`group-${groupId}-duties`);
    for (const table of ["duties", "tickets"]) chores.on("postgres_changes", { event: "*", schema: "public", table, filter: `group_id=eq.${groupId}` }, load);
    chores.subscribe();
    const onVisible = () => document.visibilityState === "visible" && load();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      sb.removeChannel(ch);
      sb.removeChannel(extra);
      sb.removeChannel(chores);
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
  const tabs: { id: Tab; label: string; icon: typeof EggIcon; badge?: number }[] = [
    { id: "log", label: "Log", icon: EggIcon },
    { id: "balances", label: "Balances", icon: ScalesIcon },
    { id: "prices", label: "Prices", icon: TagIcon },
    { id: "history", label: "History", icon: ClockIcon },
    { id: "duties", label: "Duties", icon: DutyIcon, badge: data.tickets.filter((t) => !t.closed_at && t.member_id === data.me.id).length },
    { id: "members", label: "Members", icon: PeopleIcon, badge: pendingCount },
  ];

  return (
    <main className="mx-auto max-w-md px-5 pb-28">
      <header className="sticky top-0 z-10 -mx-5 mb-3 flex items-center gap-2 bg-porcelain/95 px-3 py-3 backdrop-blur">
        <Link href="/" aria-label="All flats" className="grid h-10 w-10 place-items-center">
          <BackIcon />
        </Link>
        <h1 className="min-w-0 flex-1 truncate text-center text-lg font-semibold">{data.group.name}</h1>
        <button onClick={() => setSheet("menu")} aria-label="Menu" className="grid h-10 w-10 place-items-center">
          <MoreIcon />
        </button>
      </header>

      {sheet === "menu" && (
        <Sheet title={data.group.name} onClose={() => setSheet(null)}>
          <RowButton icon={<BellIcon />} onClick={() => setSheet("notifications")}>
            Notifications
          </RowButton>
          <RowButton icon={<EggIcon />} onClick={() => setSheet("memes")}>
            Egg dialogues
          </RowButton>
          <RowButton icon={<HomeIcon />} onClick={() => router.push("/")}>
            All flats
          </RowButton>
        </Sheet>
      )}
      <Notifications userId={data.me.user_id!} open={sheet === "notifications"} onClose={() => setSheet(null)} />

      {sheet === "memes" && <Memes userId={data.me.user_id!} value={data.meme} reload={load} onClose={() => setSheet(null)} />}

      {tab === "log" && <LogTab data={data} reload={load} startBuying={askedTab() === "buy"} />}
      {tab === "balances" && <BalancesTab data={data} reload={load} />}
      {tab === "prices" && <PricesTab data={data} />}
      {tab === "history" && <HistoryTab data={data} reload={load} />}
      {tab === "duties" && <DutiesTab data={data} reload={load} />}
      {tab === "members" && <MembersTab data={data} reload={load} />}

      <nav className="fixed inset-x-0 bottom-0 z-10 border-t border-sand bg-porcelain/95 pb-[env(safe-area-inset-bottom)] backdrop-blur">
        <div className="mx-auto flex max-w-md">
          {tabs.map((t) => (
            <button
              key={t.id}
              onClick={() => {
                setTab(t.id);
                window.scrollTo(0, 0);
              }}
              aria-current={tab === t.id ? "page" : undefined}
              className={`relative flex flex-1 flex-col items-center gap-1 pb-2.5 pt-2.5 text-xs ${tab === t.id ? "font-semibold text-plum" : "text-espresso"}`}
            >
              <t.icon filled={tab === t.id} />
              {t.label}
              {!!t.badge && (
                <span className="absolute left-1/2 top-1.5 ml-2 rounded-full bg-owes px-1.5 text-[10px] text-white">{t.badge}</span>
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
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center px-6 text-center text-quiet">
      <div>{children}</div>
      <Link href="/" className="mt-6 text-sm underline">
        Back to my flats
      </Link>
    </main>
  );
}
