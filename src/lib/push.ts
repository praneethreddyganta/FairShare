// Browser side of notifications: permission, this device's subscription, and telling the server about new entries.
import { getSupabase } from "./supabase/client";

const KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;

export type PushState = "unconfigured" | "unsupported" | "needs-install" | "blocked" | "off" | "on";

const supported = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

async function subscription(): Promise<PushSubscription | null> {
  if (!supported()) return null;
  const reg = await navigator.serviceWorker.getRegistration("/");
  return (await reg?.pushManager.getSubscription()) ?? null;
}

async function save(sub: PushSubscription) {
  const { keys } = sub.toJSON();
  const { error } = await getSupabase().rpc("save_push_subscription", {
    p_endpoint: sub.endpoint,
    p_p256dh: keys?.p256dh,
    p_auth: keys?.auth,
  });
  if (error) throw new Error(error.message);
}

/** Where this device stands. Also re-saves a live subscription, in case the server lost it. */
export async function pushState(): Promise<PushState> {
  if (!KEY) return "unconfigured";
  if (!supported()) return /iPhone|iPad|iPod/.test(navigator.userAgent) ? "needs-install" : "unsupported";
  if (Notification.permission === "denied") return "blocked";
  const sub = await subscription();
  if (!sub || Notification.permission !== "granted") return "off";
  await save(sub);
  return "on";
}

function keyBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const raw = atob(base64url.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

/** Call from a tap: browsers only ask for permission then. */
export async function enablePush(): Promise<PushState> {
  const answer = await Notification.requestPermission();
  if (answer !== "granted") return answer === "denied" ? "blocked" : "off";
  await navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" });
  const reg = await navigator.serviceWorker.ready;
  const options = { userVisibleOnly: true, applicationServerKey: keyBytes(KEY!) };
  let sub: PushSubscription;
  try {
    sub = await reg.pushManager.subscribe(options);
  } catch (e) {
    // an old subscription made with a different server key blocks a new one
    const old = await reg.pushManager.getSubscription();
    if (!old) throw e;
    await old.unsubscribe();
    sub = await reg.pushManager.subscribe(options);
  }
  await save(sub);
  return "on";
}

export async function disablePush(): Promise<void> {
  const sub = await subscription();
  if (!sub) return;
  await getSupabase().from("push_subscriptions").delete().eq("endpoint", sub.endpoint);
  await sub.unsubscribe();
}

/** Tell the flat about a saved entry. Never blocks or fails the save itself. */
export function announce(kind: "log" | "purchase" | "ticket", id: string) {
  fetch("/api/notify", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ kind, id }),
    keepalive: true,
  }).catch((e) => console.warn("notify failed", e));
}
