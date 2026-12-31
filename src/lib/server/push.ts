// Server only: reads with the Supabase secret key and sends web push messages.
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { sendNotification, setVapidDetails } from "web-push";
import { lowStockPush, type Push } from "@/lib/messages";
import type { Meme } from "@/lib/memes";
import { stockStatus, unitsLeft, type StockStatus } from "@/lib/stock";

const DAY = 86_400_000;
export type Pref = "activity" | "low_stock" | "reminder";

/** null until the notification settings are added on Vercel; the rest of the app works without them. */
export function getAdmin(): SupabaseClient | null {
  const { NEXT_PUBLIC_SUPABASE_URL: url, SUPABASE_SERVICE_ROLE_KEY: key } = process.env;
  const { NEXT_PUBLIC_VAPID_PUBLIC_KEY: pub, VAPID_PRIVATE_KEY: priv } = process.env;
  if (!url || !key || !pub || !priv) return null;
  const site = process.env.VERCEL_PROJECT_PRODUCTION_URL ?? "fair-share-chi.vercel.app";
  setVapidDetails(`https://${site}`, pub, priv);
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

// Endpoints come from users' browsers, so only call real push services with them.
const PUSH_HOSTS = [".googleapis.com", ".google.com", ".mozilla.com", ".mozaws.net", ".apple.com", ".windows.com"];
export function isPushEndpoint(endpoint: string): boolean {
  try {
    const u = new URL(endpoint);
    return u.protocol === "https:" && !u.port && PUSH_HOSTS.some((h) => u.hostname.endsWith(h));
  } catch {
    return false;
  }
}

/** true for the first caller with this key, false for everyone after */
export async function claim(db: SupabaseClient, key: string): Promise<boolean> {
  const { error } = await db.from("notifications_sent").insert({ key });
  if (!error) return true;
  if (error.code === "23505") return false;
  throw new Error(error.message);
}

/** Sends to every device of these users who left `pref` on. `push` may depend on the meme language each one picked. Returns how many were delivered. */
export async function sendTo(db: SupabaseClient, userIds: string[], pref: Pref | null, push: Push | ((meme: Meme, userId: string) => Push)): Promise<number> {
  if (userIds.length === 0) return 0;
  const [prefs, subs] = await Promise.all([
    db.from("notification_prefs").select("*").in("user_id", userIds),
    db.from("push_subscriptions").select("*").in("user_id", userIds),
  ]);
  if (prefs.error ?? subs.error) throw new Error((prefs.error ?? subs.error)!.message);
  const off = new Set(pref ? prefs.data!.filter((p) => p[pref] === false).map((p) => p.user_id) : []);
  const meme = new Map(prefs.data!.map((p) => [p.user_id, p.meme as Meme]));
  const sent = await Promise.all(
    subs.data!
      .filter((s) => !off.has(s.user_id) && isPushEndpoint(s.endpoint))
      .map(async (s) => {
        try {
          await sendNotification(
            { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
            JSON.stringify(typeof push === "function" ? push(meme.get(s.user_id) ?? "off", s.user_id) : push),
            { TTL: 12 * 3600, timeout: 8000 },
          );
          return true;
        } catch (e) {
          const status = (e as { statusCode?: number }).statusCode;
          // the browser dropped this subscription: forget it
          if (status === 404 || status === 410) await db.from("push_subscriptions").delete().eq("endpoint", s.endpoint);
          else console.error("push failed", status, (e as Error).message);
          return false;
        }
      }),
  );
  return sent.filter(Boolean).length;
}

type Row = { qty: number };
export type Flat = {
  id: string;
  name: string;
  currency: string;
  unit: string;
  members: { id: string; user_id: string | null; display_name: string; status: string }[];
  recent: { member_id: string; qty: number; eaten_at: string }[];
  status: StockStatus;
  lastBuy: string | null;
};

/** Reads every row of a query; Supabase returns at most 1000 at a time. */
async function all<T>(page: (from: number, to: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T[]> {
  const out: T[] = [];
  for (;;) {
    const { data, error } = await page(out.length, out.length + 999);
    if (error) throw new Error(error.message);
    const rows = data as T[];
    out.push(...rows);
    if (rows.length < 1000) return out;
  }
}

export async function loadFlat(db: SupabaseClient, groupId: string): Promise<Flat> {
  const since = new Date(Date.now() - 30 * DAY).toISOString();
  const [g, m, it, buys, eaten, recent] = await Promise.all([
    db.from("groups").select("name,currency").eq("id", groupId).single(),
    db.from("members").select("id,user_id,display_name,status").eq("group_id", groupId),
    db.from("items").select("id,unit").eq("group_id", groupId).order("name").limit(1).single(),
    all<Row & { purchased_at: string }>((a, b) =>
      db.from("purchases").select("qty,purchased_at").eq("group_id", groupId).is("settlement_id", null).is("deleted_at", null).order("id").range(a, b),
    ),
    all<Row>((a, b) =>
      db.from("logs").select("qty").eq("group_id", groupId).is("settlement_id", null).is("deleted_at", null).order("id").range(a, b),
    ),
    all<Flat["recent"][number]>((a, b) =>
      db.from("logs").select("member_id,qty,eaten_at").eq("group_id", groupId).is("deleted_at", null).gte("eaten_at", since).order("id").range(a, b),
    ),
  ]);
  const err = g.error ?? m.error ?? it.error;
  if (err) throw new Error(err.message);
  return {
    id: groupId,
    name: g.data!.name,
    currency: g.data!.currency,
    unit: it.data!.unit,
    members: m.data as Flat["members"],
    recent,
    status: stockStatus(unitsLeft(buys, eaten), recent.map((l) => ({ qty: l.qty, at: l.eaten_at }))),
    lastBuy: buys.reduce<string | null>((max, b) => (!max || b.purchased_at > max ? b.purchased_at : max), null),
  };
}

export const userIds = (flat: Flat, except?: string) =>
  flat.members.filter((m) => m.status === "active" && m.user_id && m.user_id !== except).map((m) => m.user_id!);

/** Tells the whole flat once per restock. The purchase date survives a settle-up, so settling does not repeat it. */
export async function warnIfLow(db: SupabaseClient, flat: Flat): Promise<boolean> {
  if (!flat.status.low || !flat.lastBuy) return false;
  if (!(await claim(db, `low:${flat.id}:${flat.lastBuy}`))) return false;
  await sendTo(db, userIds(flat), "low_stock", lowStockPush(flat.id, flat.name, flat.unit, flat.status));
  return true;
}
