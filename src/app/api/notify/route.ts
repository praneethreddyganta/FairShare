import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { money } from "@/lib/format";
import { memeLine, momentFor } from "@/lib/memes";
import { atePush, boughtPush, ticketPush } from "@/lib/messages";
import { claim, getAdmin, loadFlat, sendTo, userIds, warnIfLow } from "@/lib/server/push";

const FRESH_MS = 10 * 60_000; // edits of older entries are not news

// The app calls this after it saves, edits or undoes an entry: { kind: "log" | "purchase" | "ticket", id } or { kind: "test" }.
export async function POST(request: NextRequest) {
  const store = await cookies();
  const mine = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: { getAll: () => store.getAll(), setAll: () => {} }, // proxy.ts already refreshed the session
  });
  const {
    data: { user },
  } = await mine.auth.getUser();
  if (!user) return NextResponse.json({ error: "not signed in" }, { status: 401 });

  const body = (await request.json().catch(() => null)) as { kind?: string; id?: string } | null;
  const db = getAdmin();
  if (!db) return NextResponse.json({ error: "notifications are not set up on the server" }, { status: 503 });

  try {
    if (body?.kind === "test") {
      const sent = await sendTo(db, [user.id], null, {
        title: "Notifications work",
        body: "You will hear about low stock and new entries here.",
        url: "/",
        tag: "test",
      });
      return NextResponse.json({ sent });
    }
    if (body?.kind === "ticket" && typeof body.id === "string") {
      // read as the caller, so row-level security proves they are in this flat
      const { data: t } = await mine.from("tickets").select("*").eq("id", body.id).maybeSingle();
      if (!t) return NextResponse.json({ error: "not found" }, { status: 404 });
      const flat = await loadFlat(db, t.group_id);
      const raiser = flat.members.find((m) => m.id === t.raised_by);
      const about = flat.members.find((m) => m.id === t.member_id);
      const isNews = !t.closed_at && raiser?.user_id === user.id && Date.now() - new Date(t.created_at).getTime() < FRESH_MS;
      // only the person it is about, and not when they raised it themselves
      if (isNews && about?.user_id && about.user_id !== user.id && (await claim(db, `ticket:${t.id}`))) {
        await sendTo(db, [about.user_id], null, ticketPush(flat.id, { id: t.id, duty: t.duty_name, raiser: raiser.display_name, day: t.day, note: t.note }));
      }
      return NextResponse.json({ ok: true });
    }
    if ((body?.kind !== "log" && body?.kind !== "purchase") || typeof body.id !== "string") {
      return NextResponse.json({ error: "bad request" }, { status: 400 });
    }

    // read as the caller: row-level security hides other flats' rows, so finding it proves membership
    const { data: row } = await mine.from(body.kind === "log" ? "logs" : "purchases").select("*").eq("id", body.id).maybeSingle();
    if (!row) return NextResponse.json({ error: "not found" }, { status: 404 });

    const flat = await loadFlat(db, row.group_id);
    const byId = (id: string) => flat.members.find((m) => m.id === id);
    const nameOf = (id: string) => byId(id)?.display_name ?? "Someone";
    const actor = body.kind === "log" ? row.entered_by : row.created_by;
    const isNews =
      !row.deleted_at && byId(actor)?.user_id === user.id && Date.now() - new Date(row.created_at).getTime() < FRESH_MS;

    if (isNews && (await claim(db, `${body.kind}:${row.id}`))) {
      const stock = flat.status.stock;
      // an entry for an earlier day says which day
      const dayOf = (d: string) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" }).format(new Date(d));
      const day = body.kind === "log" && dayOf(row.eaten_at) !== dayOf(row.created_at) ? dayOf(row.eaten_at) : null;
      await sendTo(db, userIds(flat, user.id), "activity", (meme) =>
        body.kind === "log"
          ? atePush(flat.id, flat.name, flat.unit, {
              id: row.id,
              actor: nameOf(actor),
              eater: nameOf(row.member_id),
              qty: row.qty,
              stock,
              day,
              line: memeLine(meme, momentFor(row.qty), row.qty, row.id),
            })
          : boughtPush(flat.id, flat.name, flat.unit, { id: row.id, payer: nameOf(row.paid_by), qty: row.qty, price: money(row.amount, flat.currency), stock }),
      );
    }
    const low = await warnIfLow(db, flat);
    return NextResponse.json({ low });
  } catch (e) {
    console.error("notify failed", e);
    return NextResponse.json({ error: "could not send" }, { status: 500 });
  }
}
