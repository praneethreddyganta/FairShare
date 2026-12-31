import { NextResponse, type NextRequest } from "next/server";
import { memeLine, weekMoment } from "@/lib/memes";
import { dailyPush, type Today } from "@/lib/messages";
import { claim, getAdmin, loadFlat, sendTo, userIds, warnIfLow } from "@/lib/server/push";

export const maxDuration = 60;

const TZ = "Asia/Kolkata"; // same timezone as the schedule in vercel.json
const dayOf = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(d);

// Called once a day by the schedule in vercel.json.
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "not allowed" }, { status: 401 });
  }
  const db = getAdmin();
  if (!db) return NextResponse.json({ error: "notifications are not set up on the server" }, { status: 503 });

  // only flats where someone can actually receive a push
  const subs = await db.from("push_subscriptions").select("user_id");
  if (subs.error) return NextResponse.json({ error: subs.error.message }, { status: 500 });
  const reachable = new Set(subs.data.map((s) => s.user_id as string));
  const mem = await db.from("members").select("group_id").eq("status", "active").in("user_id", [...reachable]);
  if (mem.error) return NextResponse.json({ error: mem.error.message }, { status: 500 });

  const today = dayOf(new Date());
  const sunday = new Date(`${today}T00:00:00Z`).getUTCDay() === 0;
  const byUser = new Map<string, Today[]>();
  let failed = 0;
  for (const groupId of new Set(mem.data.map((m) => m.group_id as string))) {
    try {
      const flat = await loadFlat(db, groupId);
      await warnIfLow(db, flat);
      for (const uid of userIds(flat).filter((u) => reachable.has(u))) {
        const me = flat.members.find((m) => m.user_id === uid)!.id;
        const eaten = flat.recent
          .filter((l) => l.member_id === me && dayOf(new Date(l.eaten_at)) === today)
          .reduce((s, l) => s + l.qty, 0);
        const week = weekMoment(flat.recent.map((l) => ({ memberId: l.member_id, qty: l.qty, at: l.eaten_at })), me);
        byUser.set(uid, [...(byUser.get(uid) ?? []), { groupId, flat: flat.name, unit: flat.unit, eaten, status: flat.status, week }]);
      }
    } catch (e) {
      failed++;
      console.error("daily reminder: flat failed", groupId, e);
    }
  }

  let sent = 0;
  for (const [uid, flats] of byUser) {
    try {
      // a schedule can fire twice; the claim keeps it to one reminder a day
      if (await claim(db, `daily:${uid}:${today}`)) sent += await sendTo(db, [uid], "reminder", (meme) => {
        const push = dailyPush(flats);
        // nothing logged today beats everything; on Sundays, compare the weeks
        const week = sunday ? flats.find((f) => f.week)?.week : null;
        const line = flats.every((f) => !f.eaten)
          ? memeLine(meme, "missing", 0, today + uid)
          : week && memeLine(meme, week.moment, week.week, today + uid);
        return line ? { ...push, body: `${line} ${push.body}` } : push;
      });
    } catch (e) {
      failed++;
      console.error("daily reminder: person failed", uid, e);
    }
  }
  return NextResponse.json({ sent, failed }, { status: failed ? 500 : 200 });
}
