"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { getSupabase } from "@/lib/supabase/client";
import { extractCode } from "@/lib/format";
import { disablePush } from "@/lib/push";

type Row = {
  id: string;
  status: "pending" | "active" | "rejected" | "left";
  role: "head" | "member";
  group: { id: string; name: string } | null;
};

export default function HomePage() {
  const router = useRouter();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const sb = getSupabase();
    const {
      data: { user },
    } = await sb.auth.getUser();
    if (!user) return;
    const { data, error } = await sb
      .from("members")
      .select("id,status,role,group:groups(id,name)")
      .eq("user_id", user.id)
      .in("status", ["active", "pending"]);
    if (error) setErr(error.message);
    const list = (data ?? []) as unknown as Row[];
    setRows(list);

    // app-icon shortcuts open /?open=log|buy|prices: go straight to the flat used last
    const open = new URLSearchParams(window.location.search).get("open");
    const flats = list.filter((r) => r.status === "active" && r.group).map((r) => r.group!.id);
    const last = localStorage.getItem("fairshare:last");
    const target = flats.find((id) => id === last) ?? flats[0];
    if (open && target) router.replace(`/g/${target}?tab=${encodeURIComponent(open)}`);
  }, [router]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    setErr(null);
    const { data, error } = await getSupabase().rpc("create_group", { p_name: name.trim() });
    setBusy(false);
    if (error) return setErr(error.message);
    router.push(`/g/${data}`);
  }

  async function join(e: React.FormEvent) {
    e.preventDefault();
    if (!code.trim()) return;
    setBusy(true);
    setErr(null);
    const { data, error } = await getSupabase().rpc("join_group", { p_code: extractCode(code) });
    setBusy(false);
    if (error) return setErr(error.message);
    router.push(`/g/${data}`);
  }

  async function signOut() {
    await disablePush().catch(() => {}); // this device should stop getting this person's notifications
    navigator.clearAppBadge?.().catch(() => {});
    await getSupabase().auth.signOut();
    router.replace("/login");
  }

  const active = rows?.filter((r) => r.status === "active") ?? [];
  const pending = rows?.filter((r) => r.status === "pending") ?? [];

  return (
    <main className="mx-auto max-w-md space-y-8 px-5 py-8">
      <header className="flex items-center justify-between">
        <h1 className="text-2xl font-bold tracking-tight">FairShare</h1>
        <button onClick={signOut} className="text-sm text-stone-500 underline">
          Sign out
        </button>
      </header>

      {err && <p className="rounded-lg bg-red-100 px-3 py-2 text-sm text-red-700">{err}</p>}

      <section className="space-y-2">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-stone-500">Your flats</h2>
        {rows === null && <p className="text-stone-500">Loading…</p>}
        {rows && active.length === 0 && pending.length === 0 && (
          <p className="text-stone-500">No flats yet. Create one or join with an invite.</p>
        )}
        {active.map((r) => (
          <Link
            key={r.id}
            href={`/g/${r.group?.id}`}
            className="flex items-center justify-between rounded-xl border border-stone-300 bg-white px-4 py-3 text-stone-900 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100"
          >
            <span className="font-medium">{r.group?.name}</span>
            {r.role === "head" && <span className="text-xs text-amber-600">head</span>}
          </Link>
        ))}
        {pending.map((r) => (
          <Link
            key={r.id}
            href={`/g/${r.group?.id}`}
            className="flex items-center justify-between rounded-xl border border-dashed border-stone-400 px-4 py-3 text-stone-500"
          >
            <span>{r.group?.name}</span>
            <span className="text-xs">waiting for approval</span>
          </Link>
        ))}
      </section>

      <form onSubmit={create} className="space-y-2">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-stone-500">Create a flat</h2>
        <div className="flex gap-2">
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Flat 4B"
            maxLength={60}
            className="min-w-0 flex-1 rounded-xl border border-stone-300 bg-white px-3 py-2 text-stone-900"
          />
          <button disabled={busy} className="rounded-xl bg-amber-500 px-4 py-2 font-semibold text-stone-900">
            Create
          </button>
        </div>
      </form>

      <form onSubmit={join} className="space-y-2">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-stone-500">Join with invite</h2>
        <div className="flex gap-2">
          <input
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder="Invite link or code"
            className="min-w-0 flex-1 rounded-xl border border-stone-300 bg-white px-3 py-2 text-stone-900"
          />
          <button disabled={busy} className="rounded-xl border border-stone-400 px-4 py-2 font-semibold">
            Join
          </button>
        </div>
        <p className="text-xs text-stone-500">The flat head has to approve your request before you can see anything.</p>
      </form>
    </main>
  );
}
