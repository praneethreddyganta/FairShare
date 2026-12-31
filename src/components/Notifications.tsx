"use client";

import { useEffect, useState } from "react";
import { getSupabase } from "@/lib/supabase/client";
import { disablePush, enablePush, pushState, type PushState } from "@/lib/push";
import type { Prefs } from "@/lib/types";
import { btnGhost, btnPrimary, card } from "./ui";
import Sheet from "./Sheet";

const ALL_ON: Prefs = { activity: true, low_stock: true, reminder: true };
const LABELS: { key: Exclude<keyof Prefs, "meme">; name: string; what: string }[] = [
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

/** The settings sheet (opened from the menu), plus a one-time offer card on the page. */
export default function Notifications({ userId, open, onClose }: { userId: string; open: boolean; onClose: () => void }) {
  const [state, setState] = useState<PushState | null>(null);
  const [prefs, setPrefs] = useState<Prefs>(ALL_ON);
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

  async function toggle(key: Exclude<keyof Prefs, "meme">) {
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
      {offer && !open && (
        <div className={`${card} mb-4`}>
          <p className="font-semibold">Know before the eggs run out</p>
          <p className="mt-1 text-sm text-quiet">Get a notification when stock is low or a flatmate logs eggs. No emails.</p>
          <div className="mt-3 flex gap-2">
            <button disabled={busy} onClick={turnOn} className={btnPrimary}>
              Turn on
            </button>
            <button onClick={dismiss} className={btnGhost}>
              Not now
            </button>
          </div>
          {note && <p className="mt-2 text-sm text-owes">{note}</p>}
        </div>
      )}

      {open && (
        <Sheet title="Notifications" onClose={onClose}>
          {state && HELP[state] && <p className="text-sm text-quiet">{HELP[state]}</p>}
          {state === "off" && (
            <button disabled={busy} onClick={turnOn} className={`${btnPrimary} w-full py-3`}>
              Turn on for this device
            </button>
          )}
          {state === "on" && (
            <>
              <ul>
                {LABELS.map(({ key, name, what }) => (
                  <li key={key} className="border-t border-sand first:border-0">
                    <label className="flex cursor-pointer items-center justify-between gap-3 py-3">
                      <span>
                        <span className="block font-medium">{name}</span>
                        <span className="block text-sm text-quiet">{what}</span>
                      </span>
                      <input type="checkbox" role="switch" checked={prefs[key]} onChange={() => toggle(key)} className="h-6 w-6 shrink-0 accent-plum" />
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
          <button onClick={onClose} className="w-full py-2 text-sm text-quiet underline">
            Close
          </button>
        </Sheet>
      )}
    </>
  );
}
