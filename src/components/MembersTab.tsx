"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { getSupabase } from "@/lib/supabase/client";
import type { Member } from "@/lib/types";
import { AddPersonIcon, CopyIcon, DotsIcon, LinkIcon, MailIcon } from "./icons";
import RowButton from "./RowButton";
import Sheet, { ConfirmSheet } from "./Sheet";
import { btnGhost, btnPrimary, card, errorBox, heading, input } from "./ui";
import type { GroupData } from "./GroupApp";

type Open =
  | { kind: "member"; member: Member }
  | { kind: "gmail"; member: Member }
  | { kind: "invite" | "email" | "nameOnly" | "rename" }
  | { kind: "tag"; member: Member }
  | { kind: "confirm"; title: string; text: string; action: string; run: () => Promise<unknown> };

export default function MembersTab({ data, reload }: { data: GroupData; reload: () => Promise<void> }) {
  const { group, members, me } = data;
  const router = useRouter();
  const isHead = me.role === "head";
  const [code, setCode] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [copied, setCopied] = useState<"link" | "code" | null>(null);
  const [open, setOpen] = useState<Open | null>(null);
  const [name, setName] = useState("");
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

  function show(next: Open | null) {
    setErr(null);
    setName("");
    setEmail("");
    setOpen(next);
  }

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

  async function copy(what: "link" | "code", text: string) {
    await navigator.clipboard.writeText(text);
    setCopied(what);
    setTimeout(() => setCopied(null), 1500);
  }

  async function addNameOnly(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setErr(null);
    const { error } = await getSupabase().from("members").insert({ group_id: group.id, display_name: name.trim() });
    if (error) return setErr(error.message);
    await reload();
    show(null);
  }

  async function addByEmail(e: React.FormEvent) {
    e.preventDefault();
    if (email.trim() && (await rpc("add_member_by_email", { p_group: group.id, p_name: name, p_email: email }))) show(null);
  }

  async function rename(e: React.FormEvent) {
    e.preventDefault();
    if (name.trim() && (await rpc("rename_me", { p_group: group.id, p_name: name }))) show(null);
  }

  async function saveTag(e: React.FormEvent, member: Member) {
    e.preventDefault();
    if (await rpc("set_tag", { p_member: member.id, p_tag: name })) show(null);
  }

  async function linkGmail(e: React.FormEvent, member: Member) {
    e.preventDefault();
    if (email.trim() && (await rpc("link_member_email", { p_member: member.id, p_email: email }))) show(null);
  }

  const askNewLink = () =>
    show({
      kind: "confirm",
      title: "Make a new invite link?",
      text: "The old one stops working and unapproved requests are cleared. Current members stay.",
      action: "New link",
      run: async () => {
        const c = await rpc("regenerate_invite", { p_group: group.id });
        if (typeof c === "string") setCode(c);
      },
    });

  const askLeave = () =>
    show({
      kind: "confirm",
      title: "Leave this flat?",
      text: "You can leave only after your eggs are settled up. Your past entries stay.",
      action: "Leave",
      run: async () => {
        if (await rpc("leave_group", { p_group: group.id })) router.push("/");
      },
    });

  const problem = err && <p className="text-sm text-owes">{err}</p>;

  return (
    <div className="space-y-6">
      {err && !open && <p className={errorBox}>{err}</p>}

      {isHead && pending.length > 0 && (
        <section>
          <h2 className={heading}>Join requests</h2>
          <div className={`${card} mt-3 space-y-3 border-plum`}>
            {pending.map((m) => (
              <div key={m.id} className="space-y-2">
                <div>
                  <p className="font-medium">{m.display_name}</p>
                  <p className="break-all text-sm text-quiet">{m.email}</p>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button onClick={() => rpc("reject_member", { p_member: m.id })} className={btnGhost}>
                    Reject
                  </button>
                  <button onClick={() => rpc("approve_member", { p_member: m.id })} className={`${btnPrimary} rounded-xl py-2`}>
                    Approve
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      <section>
        <h2 className={heading}>Members</h2>
        <ul className={`${card} mt-3 divide-y divide-sand py-1`}>
          {active.map((m) => (
            <li key={m.id} className="flex items-center justify-between gap-2 py-3">
              <div className="min-w-0">
                <p className="font-medium">
                  {m.display_name}
                  {(m.role === "head" || m.id === me.id) && (
                    <span className="ml-2 text-sm font-normal text-clay">
                      {[m.role === "head" && "Head", m.id === me.id && "you"].filter(Boolean).join(" · ")}
                    </span>
                  )}
                </p>
                {m.id === me.id ? (
                  <button
                    onClick={() => {
                      show({ kind: "tag", member: m });
                      setName(m.tag ?? "");
                    }}
                    aria-label={`Tag for ${m.display_name}`}
                    className="my-0.5 block rounded-full bg-beige px-2.5 py-0.5 text-left text-sm text-plum"
                  >
                    {m.tag ?? "+ Add tag"}
                  </button>
                ) : (
                  m.tag && <p className="my-0.5 w-fit rounded-full bg-beige px-2.5 py-0.5 text-sm text-plum">{m.tag}</p>
                )}
                <p className="break-all text-sm text-quiet">{m.email ?? "no account"}</p>
                {m.email && !m.user_id && <p className="text-sm text-quiet">(not signed in yet)</p>}
              </div>
              {m.id === me.id && (
                <button
                  onClick={() => {
                    show({ kind: "rename" });
                    setName(m.display_name);
                  }}
                  className={`${btnGhost} whitespace-nowrap`}
                >
                  Edit name
                </button>
              )}
              {isHead && m.id !== me.id && (
                <button onClick={() => show({ kind: "member", member: m })} aria-label={`Options for ${m.display_name}`} className={btnGhost}>
                  <DotsIcon className="h-5 w-6" />
                </button>
              )}
            </li>
          ))}
        </ul>
      </section>

      {isHead && code && (
        <section>
          <h2 className={heading}>Invite</h2>
          <div className="mt-3 space-y-2">
            <RowButton icon={<LinkIcon />} onClick={() => show({ kind: "invite" })}>
              Invite link
            </RowButton>
            <div className={`${card} flex items-center justify-between py-2.5`}>
              <p>
                Code: <b className="ml-1 font-semibold">{code}</b>
              </p>
              <button onClick={() => copy("code", code)} aria-label="Copy code" className="flex h-9 items-center text-sm text-quiet">
                {copied === "code" ? "Copied" : <CopyIcon className="h-6 w-6 text-ink" />}
              </button>
            </div>
          </div>
        </section>
      )}

      <section>
        <h2 className={heading}>Add member</h2>
        <div className="mt-3 space-y-2">
          {isHead && (
            <RowButton icon={<MailIcon />} onClick={() => show({ kind: "email" })}>
              Add by email (approve instantly)
            </RowButton>
          )}
          <RowButton icon={<AddPersonIcon />} onClick={() => show({ kind: "nameOnly" })}>
            Add a flatmate without an account
          </RowButton>
        </div>
      </section>

      <button onClick={askLeave} className="w-full py-2 font-medium text-plum underline underline-offset-4">
        Leave this flat
      </button>

      {open?.kind === "confirm" && (
        <ConfirmSheet title={open.title} text={open.text} action={open.action} onConfirm={open.run} onClose={() => setOpen(null)} />
      )}

      {open?.kind === "invite" && (
        <Sheet title="Invite link" onClose={() => show(null)}>
          <p className="break-all rounded-xl bg-beige px-3 py-2.5">{link}</p>
          <p className="text-sm text-quiet">Anyone who opens the link is only a request until you approve them.</p>
          <div className="grid grid-cols-2 gap-2">
            <button onClick={() => copy("link", link)} className={btnPrimary}>
              {copied === "link" ? "Copied" : "Copy link"}
            </button>
            <a
              href={`https://wa.me/?text=${encodeURIComponent(`Join ${group.name} on FairShare: ${link}`)}`}
              target="_blank"
              rel="noreferrer"
              className={`${btnGhost} grid place-items-center text-base`}
            >
              WhatsApp
            </a>
          </div>
          <button onClick={askNewLink} className="w-full py-1 text-sm text-quiet underline underline-offset-4">
            Replace with a new link
          </button>
        </Sheet>
      )}

      {open?.kind === "email" && (
        <Sheet title="Add by email" onClose={() => show(null)}>
          <form onSubmit={addByEmail} className="space-y-3">
            <input autoFocus aria-label="Name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Name" className={`${input} w-full`} />
            <input aria-label="Gmail address" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@gmail.com" type="email" className={`${input} w-full`} />
            <p className="text-sm text-quiet">They are approved at once and get in when they sign in with this Gmail.</p>
            {problem}
            <button disabled={!email.trim()} className={`${btnPrimary} w-full`}>
              Add
            </button>
          </form>
        </Sheet>
      )}

      {open?.kind === "nameOnly" && (
        <Sheet title="Add a flatmate without an account" onClose={() => show(null)}>
          <form onSubmit={addNameOnly} className="space-y-3">
            <input autoFocus aria-label="Name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Name" maxLength={40} className={`${input} w-full`} />
            <p className="text-sm text-quiet">Anyone here can log eggs for them. The head can link a Gmail later.</p>
            {problem}
            <button disabled={!name.trim()} className={`${btnPrimary} w-full`}>
              Add
            </button>
          </form>
        </Sheet>
      )}

      {open?.kind === "rename" && (
        <Sheet title="Edit your name" onClose={() => show(null)}>
          <form onSubmit={rename} className="space-y-3">
            <input autoFocus aria-label="Your name" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} className={`${input} w-full`} />
            {problem}
            <button disabled={!name.trim()} className={`${btnPrimary} w-full`}>
              Save
            </button>
          </form>
        </Sheet>
      )}

      {open?.kind === "tag" && (
        <Sheet title={`Tag for ${open.member.display_name}`} onClose={() => show(null)}>
          <form onSubmit={(e) => saveTag(e, open.member)} className="space-y-3">
            <input autoFocus aria-label="Tag" value={name} onChange={(e) => setName(e.target.value)} maxLength={30} placeholder="Egg monster" className={`${input} w-full`} />
            <p className="text-sm text-quiet">Everyone in the flat sees it. Leave it empty to remove it.</p>
            {problem}
            <button className={`${btnPrimary} w-full`}>Save</button>
          </form>
        </Sheet>
      )}

      {open?.kind === "gmail" && (
        <Sheet title={`Link a Gmail to ${open.member.display_name}`} onClose={() => show(null)}>
          <form onSubmit={(e) => linkGmail(e, open.member)} className="space-y-3">
            <input autoFocus aria-label="Gmail address" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@gmail.com" type="email" className={`${input} w-full`} />
            {problem}
            <button disabled={!email.trim()} className={`${btnPrimary} w-full`}>
              Link
            </button>
          </form>
        </Sheet>
      )}

      {open?.kind === "member" && (
        <Sheet title={open.member.display_name} onClose={() => show(null)}>
          <div className="space-y-2">
            {open.member.user_id ? (
              <button
                onClick={() =>
                  show({
                    kind: "confirm",
                    title: `Make ${open.member.display_name} the head?`,
                    text: "You'll become a regular member.",
                    action: "Make head",
                    run: () => rpc("transfer_head", { p_group: group.id, p_to: open.member.id }),
                  })
                }
                className={`${btnGhost} w-full py-3 text-base`}
              >
                Make head
              </button>
            ) : (
              <button onClick={() => show({ kind: "gmail", member: open.member })} className={`${btnGhost} w-full py-3 text-base`}>
                Link Gmail
              </button>
            )}
            <button
              onClick={() =>
                show({
                  kind: "confirm",
                  title: `Remove ${open.member.display_name}?`,
                  text: "They must be settled up first. Their past entries stay.",
                  action: "Remove",
                  run: () => rpc("remove_member", { p_member: open.member.id }),
                })
              }
              className={`${btnGhost} w-full py-3 text-base text-owes`}
            >
              Remove from flat
            </button>
          </div>
        </Sheet>
      )}
    </div>
  );
}
