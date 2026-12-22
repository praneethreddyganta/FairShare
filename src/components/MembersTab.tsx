"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { getSupabase } from "@/lib/supabase/client";
import { btnGhost, btnPrimary, card, input, label } from "./ui";
import type { GroupData } from "./GroupApp";

export default function MembersTab({ data, reload }: { data: GroupData; reload: () => Promise<void> }) {
  const { group, members, me } = data;
  const router = useRouter();
  const isHead = me.role === "head";
  const [code, setCode] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [nameOnly, setNameOnly] = useState("");
  const [emailName, setEmailName] = useState("");
  const [email, setEmail] = useState("");

  useEffect(() => {
    if (!isHead) return;
    getSupabase()
      .from("group_invites")
      .select("code")
      .eq("group_id", group.id)
      .maybeSingle()
      .then(({ data: d }) => setCode(d?.code ?? null));
  }, [isHead, group.id]);

  const link = code && typeof window !== "undefined" ? `${window.location.origin}/join/${code}` : "";
  const active = members.filter((m) => m.status === "active");
  const pending = members.filter((m) => m.status === "pending");

  async function rpc(fn: string, args: Record<string, unknown>) {
    setErr(null);
    const { data: d, error } = await getSupabase().rpc(fn, args);
    if (error) {
      setErr(error.message);
      return null;
    }
    await reload();
    return d ?? true;
  }

  async function regenerate() {
    if (!window.confirm("Make a new invite link? The old one stops working and unapproved requests are cleared. Current members stay.")) return;
    const c = await rpc("regenerate_invite", { p_group: group.id });
    if (typeof c === "string") setCode(c);
  }

  async function addNameOnly(e: React.FormEvent) {
    e.preventDefault();
    if (!nameOnly.trim()) return;
    setErr(null);
    const { error } = await getSupabase().from("members").insert({ group_id: group.id, display_name: nameOnly.trim() });
    if (error) return setErr(error.message);
    setNameOnly("");
    await reload();
  }

  async function addByEmail(e: React.FormEvent) {
    e.preventDefault();
    if (!email.trim()) return;
    const ok = await rpc("add_member_by_email", { p_group: group.id, p_name: emailName, p_email: email });
    if (ok) {
      setEmail("");
      setEmailName("");
    }
  }

  async function linkEmail(id: string, who: string) {
    const address = window.prompt(`Gmail address for ${who}`);
    if (address?.trim()) await rpc("link_member_email", { p_member: id, p_email: address });
  }

  async function leave() {
    if (!window.confirm("Leave this flat? Your past entries stay so the maths still works.")) return;
    const ok = await rpc("leave_group", { p_group: group.id });
    if (ok) router.push("/");
  }

  return (
    <div className="space-y-4">
      {err && <p className="rounded-lg bg-red-100 px-3 py-2 text-sm text-red-700">{err}</p>}

      {isHead && pending.length > 0 && (
        <div className={`${card} space-y-2 border-amber-400`}>
          <p className={label}>Join requests</p>
          {pending.map((m) => (
            <div key={m.id} className="flex items-center justify-between gap-2">
              <div>
                <p className="font-medium">{m.display_name}</p>
                <p className="text-xs text-stone-500">{m.email}</p>
              </div>
              <div className="flex gap-1">
                <button onClick={() => rpc("approve_member", { p_member: m.id })} className={btnPrimary}>
                  Approve
                </button>
                <button onClick={() => rpc("reject_member", { p_member: m.id })} className={btnGhost}>
                  Reject
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className={`${card} space-y-2`}>
        <p className={label}>Members</p>
        {active.map((m) => (
          <div key={m.id} className="flex items-center justify-between gap-2 border-t border-stone-100 py-1 first:border-0 dark:border-stone-800">
            <div>
              <p className="font-medium">
                {m.display_name}
                {m.role === "head" && <span className="ml-2 text-xs text-amber-600">head</span>}
                {m.id === me.id && <span className="ml-2 text-xs text-stone-500">you</span>}
              </p>
              <p className="text-xs text-stone-500">{m.user_id ? m.email : m.email ? `${m.email} (not signed in yet)` : "no account"}</p>
            </div>
            {isHead && m.id !== me.id && (
              <div className="flex gap-1">
                {m.user_id && (
                  <button
                    onClick={() => window.confirm(`Make ${m.display_name} the head? You'll become a regular member.`) && rpc("transfer_head", { p_group: group.id, p_to: m.id })}
                    className={btnGhost}
                  >
                    Make head
                  </button>
                )}
                {!m.user_id && (
                  <button onClick={() => linkEmail(m.id, m.display_name)} className={btnGhost}>
                    Link Gmail
                  </button>
                )}
                <button
                  onClick={() => window.confirm(`Remove ${m.display_name}? Their past entries stay.`) && rpc("remove_member", { p_member: m.id })}
                  className={btnGhost}
                >
                  Remove
                </button>
              </div>
            )}
          </div>
        ))}
      </div>

      {isHead && code && (
        <div className={`${card} space-y-3`}>
          <p className={label}>Invite</p>
          <p className="break-all text-sm text-stone-600 dark:text-stone-400">{link}</p>
          <p className="text-sm">
            Code: <b className="tracking-wider">{code}</b>
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={async () => {
                await navigator.clipboard.writeText(link);
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              }}
              className={btnGhost}
            >
              {copied ? "Copied" : "Copy link"}
            </button>
            <a
              href={`https://wa.me/?text=${encodeURIComponent(`Join ${group.name} on FairShare: ${link}`)}`}
              target="_blank"
              rel="noreferrer"
              className={btnGhost}
            >
              WhatsApp
            </a>
            <button onClick={regenerate} className={btnGhost}>
              New link
            </button>
          </div>
          <p className="text-xs text-stone-500">Anyone who opens the link is only a request until you approve them.</p>
        </div>
      )}

      {isHead && (
        <form onSubmit={addByEmail} className={`${card} space-y-2`}>
          <p className={label}>Add by Gmail (approved instantly)</p>
          <input value={emailName} onChange={(e) => setEmailName(e.target.value)} placeholder="Name" className={`${input} w-full`} />
          <div className="flex gap-2">
            <input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@gmail.com" type="email" className={`${input} flex-1`} />
            <button className={btnPrimary}>Add</button>
          </div>
        </form>
      )}

      <form onSubmit={addNameOnly} className={`${card} space-y-2`}>
        <p className={label}>Add a flatmate without an account</p>
        <div className="flex gap-2">
          <input value={nameOnly} onChange={(e) => setNameOnly(e.target.value)} placeholder="Name" maxLength={40} className={`${input} flex-1`} />
          <button className={btnGhost}>Add</button>
        </div>
        <p className="text-xs text-stone-500">Anyone here can log eggs for them. The head can link a Gmail later.</p>
      </form>

      <button onClick={leave} className="w-full py-2 text-sm text-red-600 underline">
        Leave this flat
      </button>
    </div>
  );
}
