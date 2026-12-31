import type { SupabaseClient } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";

const send = vi.hoisted(() => vi.fn());
vi.mock("web-push", () => ({ sendNotification: send, setVapidDetails: vi.fn() }));

import { dailyPush } from "@/lib/messages";
import { isPushEndpoint, sendTo, warnIfLow, type Flat } from "./push";

type Rows = Record<string, Record<string, unknown>[]>;

/** just enough of the Supabase client for push.ts */
function fakeDb(tables: Rows) {
  return {
    from: (t: string) => ({
      select: () => ({ in: async (c: string, v: unknown[]) => ({ data: tables[t].filter((r) => v.includes(r[c])), error: null }) }),
      insert: async (row: { key: string }) => {
        if (tables[t].some((r) => r.key === row.key)) return { error: { code: "23505", message: "duplicate" } };
        tables[t].push(row);
        return { error: null };
      },
      delete: () => ({
        eq: async (c: string, v: unknown) => {
          tables[t] = tables[t].filter((r) => r[c] !== v);
          return { error: null };
        },
      }),
    }),
  } as unknown as SupabaseClient;
}
const sub = (user: string) => ({ user_id: user, endpoint: `https://fcm.googleapis.com/${user}`, p256dh: "p", auth: "a" });
const push = { title: "t", body: "b", url: "/", tag: "x" };
const sentTo = () => send.mock.calls.map(([s]) => s.endpoint.split("/").pop());

let tables: Rows;
beforeEach(() => {
  send.mockReset().mockResolvedValue({});
  tables = {
    notification_prefs: [{ user_id: "b", activity: true, low_stock: true, reminder: false }],
    push_subscriptions: [sub("a"), sub("b"), sub("c")],
    notifications_sent: [],
  };
});

describe("sendTo", () => {
  it("respects each person's switches; no saved choice means on", async () => {
    expect(await sendTo(fakeDb(tables), ["a", "b"], "reminder", push)).toBe(1);
    expect(sentTo()).toEqual(["a"]);
  });

  it("forgets devices that unsubscribed, keeps them on other failures", async () => {
    send.mockRejectedValueOnce({ statusCode: 410 }).mockRejectedValueOnce({ statusCode: 500, message: "down" });
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await sendTo(fakeDb(tables), ["a", "b", "c"], "activity", push)).toBe(1);
    expect(tables.push_subscriptions.map((s) => s.user_id)).toEqual(["b", "c"]);
  });

  it("never calls an address that is not a push service", () => {
    expect(isPushEndpoint("https://web.push.apple.com/x")).toBe(true);
    expect(isPushEndpoint("https://wns2-pn1p.notify.windows.com/w/?token=x")).toBe(true);
    for (const bad of ["http://fcm.googleapis.com/x", "https://evil.com/x", "https://fcm.googleapis.com.evil.com/x", "https://fcm.googleapis.com:8080/x", "nope"]) {
      expect(isPushEndpoint(bad)).toBe(false);
    }
  });
});

describe("warnIfLow", () => {
  const flat = (stock: number, lastBuy: string): Flat => ({
    id: "g",
    name: "Flat 4B",
    currency: "₹",
    unit: "egg",
    members: ["a", "b", "c"].map((u) => ({ id: `m${u}`, user_id: u, display_name: u, status: u === "c" ? "left" : "active" })),
    recent: [],
    status: { stock, perDay: 12, lowBelow: 12, low: stock < 12 },
    lastBuy,
  });

  it("tells every active member once, then again only after a restock", async () => {
    const db = fakeDb(tables);
    expect(await warnIfLow(db, flat(12, "d1"))).toBe(false);
    expect(await warnIfLow(db, flat(11, "d1"))).toBe(true);
    expect(sentTo()).toEqual(["a", "b"]);
    expect(await warnIfLow(db, flat(3, "d1"))).toBe(false);
    expect(await warnIfLow(db, flat(3, "d2"))).toBe(true);
    expect(JSON.parse(send.mock.calls[0][1])).toMatchObject({ title: "Only 11 eggs left in Flat 4B", stock: 11 });
  });
});

describe("dailyPush", () => {
  const status = { stock: 5, perDay: 12, lowBelow: 12, low: true };
  it("words the reminder by whether they logged today", () => {
    const one = { groupId: "g", flat: "Flat 4B", unit: "egg", status };
    expect(dailyPush([{ ...one, eaten: 0 }]).title).toBe("Did you have any eggs today?");
    expect(dailyPush([{ ...one, eaten: 1 }])).toMatchObject({ title: "You logged 1 egg today", body: "Anything to add? 5 eggs left, time to buy more." });
    expect(dailyPush([{ ...one, eaten: 0 }, { ...one, flat: "Home", eaten: 0 }]).body).toContain("Flat 4B, Home");
  });
});
