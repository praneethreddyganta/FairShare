"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { getSupabase } from "@/lib/supabase/client";
import { extractCode } from "@/lib/format";
import { disablePush } from "@/lib/push";
import RowButton from "@/components/RowButton";
import Sheet from "@/components/Sheet";
import { LinkIcon, NextIcon, PersonIcon, PlusIcon } from "@/components/icons";
import { btnPrimary, errorBox, heading, input } from "@/components/ui";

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
  const [email, setEmail] = useState("");
  const [sheet, setSheet] = useState<"account" | "create" | "join" | null>(null);

  function close() {
    setSheet(null);
    setErr(null);
  }

  const load = useCallback(async () => {
    const sb = getSupabase();
    const {
      data: { user },
    } = await sb.auth.getUser();
    if (!user) return;
    setEmail(user.email ?? "");
    const { data, error } = await sb
      .from("members")
      // name the foreign key: reactions also links members to groups, so a bare groups() is ambiguous
      .select("id,status,role,group:groups!members_group_id_fkey(id,name)")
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
    <main className="relative mx-auto flex min-h-screen max-w-md flex-col gap-8 overflow-hidden px-5 pb-28 pt-6">
      <BrushStrokes />
      <header className="flex items-center justify-between">
        <h1 className="font-serif text-3xl font-semibold tracking-tight">FairShare</h1>
        <button onClick={() => setSheet("account")} aria-label="Your account" className="grid h-11 w-11 place-items-center rounded-full bg-sand/70">
          <PersonIcon />
        </button>
      </header>

      {err && !sheet && <p className={errorBox}>{err}</p>}

      <section className="space-y-3">
        <h2 className={heading}>Your flats</h2>
        {rows === null && <p className="text-quiet">Loading…</p>}
        {rows && active.length === 0 && pending.length === 0 && (
          <p className="text-quiet">No flats yet. Create one or join with an invite.</p>
        )}
        {active.map((r) => (
          <Link key={r.id} href={`/g/${r.group?.id}`} className="block overflow-hidden rounded-2xl border border-sand bg-beige shadow-[0_2px_6px_rgb(91_62_46/0.12)]">
            <span aria-hidden className="block h-36 bg-[url(/photo-flat.webp)] bg-cover bg-[center_bottom]" />
            <span className="relative -mt-4 flex items-center gap-3 rounded-t-2xl bg-beige px-5 py-4">
              <span className="min-w-0 flex-1">
                <span className="block text-2xl font-semibold leading-tight">{r.group?.name}</span>
                {r.role === "head" && <span className="mt-2 inline-block rounded-lg bg-taupe/70 px-3 py-0.5 text-sm font-medium">Head</span>}
              </span>
              <NextIcon />
            </span>
          </Link>
        ))}
        {pending.map((r) => (
          <Link key={r.id} href={`/g/${r.group?.id}`} className="flex items-center justify-between rounded-2xl border border-dashed border-taupe px-4 py-3.5 text-quiet">
            <span>{r.group?.name}</span>
            <span className="text-sm">waiting for approval</span>
          </Link>
        ))}
      </section>

      <section className="space-y-3">
        <h2 className={heading}>Create a flat</h2>
        <RowButton icon={<PlusIcon />} onClick={() => setSheet("create")}>
          Create new flat
        </RowButton>
      </section>

      <section className="space-y-3">
        <h2 className={heading}>Join a flat</h2>
        <RowButton icon={<LinkIcon />} onClick={() => setSheet("join")}>
          Enter invite link or code
        </RowButton>
        <p className="text-sm text-quiet">The flat head has to approve your request before you can see anything.</p>
      </section>

      {sheet === "account" && (
        <Sheet title="Your account" onClose={close}>
          <p className="break-all text-quiet">{email}</p>
          <button onClick={signOut} className={`${btnPrimary} w-full`}>
            Sign out
          </button>
        </Sheet>
      )}
      {sheet === "create" && (
        <Sheet title="Create a flat" onClose={close}>
          <form onSubmit={create} className="space-y-4">
            <input autoFocus aria-label="Flat name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Flat 4B" maxLength={60} className={`${input} w-full`} />
            {err && <p className="text-sm text-owes">{err}</p>}
            <button disabled={busy || !name.trim()} className={`${btnPrimary} w-full`}>
              Create
            </button>
          </form>
        </Sheet>
      )}
      {sheet === "join" && (
        <Sheet title="Join a flat" onClose={close}>
          <form onSubmit={join} className="space-y-4">
            <input autoFocus aria-label="Invite link or code" value={code} onChange={(e) => setCode(e.target.value)} placeholder="Invite link or code" className={`${input} w-full`} />
            {err && <p className="text-sm text-owes">{err}</p>}
            <button disabled={busy || !code.trim()} className={`${btnPrimary} w-full`}>
              Ask to join
            </button>
          </form>
        </Sheet>
      )}
    </main>
  );
}

/** the two painted plum strokes in the bottom corner */
function BrushStrokes() {
  return (
    <svg viewBox="0 0 120 80" aria-hidden className="pointer-events-none absolute bottom-0 right-0 -z-10 w-52 text-plum/45" fill="currentColor">
      <filter id="brush">
        <feTurbulence type="fractalNoise" baseFrequency="0.035 0.4" numOctaves="2" seed="4" />
        <feDisplacementMap in="SourceGraphic" scale="5" />
      </filter>
      <g filter="url(#brush)">
        <path d="M2 82C6 48 32 14 68 3c4-1 7 3 4 6C48 27 34 50 26 82Z" />
        <path d="M44 82C54 50 86 24 126 14v26C100 44 84 60 78 82Z" />
      </g>
    </svg>
  );
}
