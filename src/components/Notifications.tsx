"use client";

import { useEffect, useState } from "react";
import { getSupabase } from "@/lib/supabase/client";
import { disablePush, enablePush, pushState, type PushState } from "@/lib/push";
import type { Prefs } from "@/lib/types";
import { btnGhost, btnPrimary, card } from "./ui";
import Sheet from "./Sheet";

const ALL_ON: Prefs = { activity: true, low_stock: true, reminder: true };
const LABELS: { key: keyof Prefs; name: string; what: string }[] = [
  { key: "low_stock", name: "Running low", what: "When less than a day of eggs is left" },
  { key: "activity", name: "New entries", what: "When a flatmate logs eggs or a purchase" },
  { key: "reminder", name: "Daily reminder", what: "Once a day around 9 pm, to update your count" },
];
const HELP: Partial<Record<PushState, string>> = {
  unconfigured: "Notifications are not set up on the server yet.",
  unsupported: "This browser can't show notifications. Try Chrome, Edge or Firefox.",
  "needs-install": "On iPhone, add FairShare to your Home Screen first (Share, then Add to Home Screen), and open it from there.",
  blocked: "Notifications are blocked for this site. Allow them in your browser's site settings, then come back.",
};
const DISMISSED = "fairshare:push-dismissed";

/** Bell in the header with the settings behind it, plus a one-time offer card on the page. */
export default function Notifications({ userId }: { userId: string }) {
  const [state, setState] = useState<PushState | null>(null);
  const [prefs, setPrefs] = useState<Prefs>(ALL_ON);
  const [open, setOpen] = useState(false);
  const [offer, setOffer] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    pushState()
      .then((s) => {
        setState(s);
        setOffer(s === "off" && !localStorage.getItem(DISMISSED));
      })
      .catch((e) => {
        console.warn("notifications", e);
        setState("off");
      });
    getSupabase()
      .from("notification_prefs")
      .select("activity,low_stock,reminder")
      .maybeSingle()
      .then(({ data }) => data && setPrefs(data as Prefs));
  }, []);

  function dismiss() {
    localStorage.setItem(DISMISSED, "1");
    setOffer(false);
  }

  async function run(job: () => Promise<void>) {
    setBusy(true);
    setNote(null);
    try {
      await job();
    } catch (e) {
      setNote(e instanceof Error ? e.message : "Something went wrong. Try again.");
    }
    setBusy(false);
  }

  const turnOn = () =>
    run(async () => {
      const s = await enablePush();
      setState(s);
      if (s === "on") setOffer(false);
    });
  const turnOff = () =>
    run(async () => {
      await disablePush();
      setState("off");
    });
  const test = () =>
    run(async () => {
      const r = await fetch("/api/notify", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ kind: "test" }),
      });
      const { sent, error } = await r.json();
      setNote(error ? `Test failed: ${error}.` : sent ? "Sent. It should show up in a moment." : "It could not reach this device. Turn notifications off and on again.");
    });

  async function toggle(key: keyof Prefs) {
    const next = { ...prefs, [key]: !prefs[key] };
    setPrefs(next);
    const { error } = await getSupabase().from("notification_prefs").upsert({ user_id: userId, ...next });
    if (error) {
      setPrefs(prefs);
      setNote(error.message);
    }
  }

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        aria-label={state === "on" ? "Notifications are on" : "Notifications are off"}
        className="relative grid h-9 w-9 place-items-center rounded-full border border-stone-300 dark:border-stone-700"
      >
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M6 9a6 6 0 1 1 12 0c0 5 2 6.5 2 6.5H4S6 14 6 9Z" />
          <path d="M10 19a2 2 0 0 0 4 0" />
        </svg>
        {state === "on" && <span className="absolute right-0 top-0 h-2.5 w-2.5 rounded-full border-2 border-white bg-green-600 dark:border-stone-950" />}
      </button>

      {offer && !open && (
        <div className={`${card} order-last w-full`}>
          <p className="font-semibold">Know before the eggs run out</p>
          <p className="mt-1 text-sm text-stone-500">Get a notification when stock is low or a flatmate logs eggs. No emails.</p>
          <div className="mt-3 flex gap-2">
            <button disabled={busy} onClick={turnOn} className={btnPrimary}>
              Turn on
            </button>
            <button onClick={dismiss} className={btnGhost}>
              Not now
            </button>
          </div>
          {note && <p className="mt-2 text-sm text-red-600">{note}</p>}
        </div>
      )}

      {open && (
        <Sheet title="Notifications" onClose={() => setOpen(false)}>
          {state && HELP[state] && <p className="text-sm text-stone-500">{HELP[state]}</p>}
          {state === "off" && (
            <button disabled={busy} onClick={turnOn} className={`${btnPrimary} w-full py-3`}>
              Turn on for this device
            </button>
          )}
          {state === "on" && (
            <>
              <ul>
                {LABELS.map(({ key, name, what }) => (
                  <li key={key} className="border-t border-stone-100 first:border-0 dark:border-stone-800">
                    <label className="flex cursor-pointer items-center justify-between gap-3 py-3">
                      <span>
                        <span className="block font-medium">{name}</span>
                        <span className="block text-sm text-stone-500">{what}</span>
                      </span>
                      <input type="checkbox" role="switch" checked={prefs[key]} onChange={() => toggle(key)} className="h-6 w-6 shrink-0 accent-amber-500" />
                    </label>
                  </li>
                ))}
              </ul>
              <div className="grid grid-cols-2 gap-2">
                <button disabled={busy} onClick={test} className={btnGhost}>
                  Send a test
                </button>
                <button disabled={busy} onClick={turnOff} className={btnGhost}>
                  Turn off here
                </button>
              </div>
            </>
          )}
          {note && <p className="text-sm">{note}</p>}
          <button onClick={() => setOpen(false)} className="w-full py-2 text-sm text-stone-500 underline">
            Close
          </button>
        </Sheet>
      )}
    </>
  );
}
