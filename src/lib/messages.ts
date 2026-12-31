// Wording of every push notification. Pure functions, no I/O.
import type { Moment } from "./memes";
import type { StockStatus } from "./stock";

export type Push = { title: string; body: string; url: string; tag: string; stock?: number };

export const units = (n: number, unit: string) => `${n} ${unit}${n === 1 ? "" : "s"}`;

/** "about 12 a day" */
export const rate = (perDay: number) => `about ${perDay < 10 ? Math.round(perDay * 10) / 10 : Math.round(perDay)} a day`;

export function lowStockPush(groupId: string, flat: string, unit: string, s: StockStatus): Push {
  const left = s.stock === 0 ? `No ${unit}s left` : `Only ${units(s.stock, unit)} left`;
  const why = s.perDay ? ` The flat eats ${rate(s.perDay)}.` : "";
  return {
    title: `${left} in ${flat}`,
    body: `Time to buy more.${why}`,
    url: `/g/${groupId}`,
    tag: `low-${groupId}`,
    stock: s.stock,
  };
}

export function atePush(
  groupId: string,
  flat: string,
  unit: string,
  e: { id: string; actor: string; eater: string; qty: number; stock: number; line?: string | null; day?: string | null },
): Push {
  return {
    title: e.actor === e.eater ? `${e.eater} ate ${units(e.qty, unit)}` : `${e.actor} logged ${units(e.qty, unit)} for ${e.eater}`,
    body: `${e.line ? `${e.eater}: ${e.line} ` : ""}${e.day ? `For ${e.day}. ` : ""}${units(e.stock, unit)} left in ${flat}.`,
    url: `/g/${groupId}?tab=history`,
    tag: `log-${e.id}`,
    stock: e.stock,
  };
}

export function boughtPush(
  groupId: string,
  flat: string,
  unit: string,
  e: { id: string; payer: string; qty: number; price: string; stock: number },
): Push {
  return {
    title: `${e.payer} bought ${units(e.qty, unit)} for ${e.price}`,
    body: `${units(e.stock, unit)} now in ${flat}.`,
    url: `/g/${groupId}?tab=prices`,
    tag: `buy-${e.id}`,
    stock: e.stock,
  };
}

export function ticketPush(groupId: string, e: { id: string; duty: string; raiser: string; day: string; note: string | null }): Push {
  const day = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${e.day}T00:00:00Z`));
  return {
    title: `Ticket: ${e.duty} not done`,
    body: `${e.raiser} raised it for ${day}.${e.note ? ` "${e.note}"` : ""}`,
    url: `/g/${groupId}?tab=duties`,
    tag: `ticket-${e.id}`,
  };
}

export type Today = { groupId: string; flat: string; unit: string; eaten: number; status: StockStatus; week?: { moment: Moment; week: number } | null };

/** One reminder per person per day, whatever number of flats they are in. */
export function dailyPush(flats: Today[]): Push {
  if (flats.length !== 1) {
    return { title: "Update today's count", body: `Add what you ate today in ${flats.map((f) => f.flat).join(", ")}.`, url: "/", tag: "daily" };
  }
  const f = flats[0];
  const left = `${units(f.status.stock, f.unit)} left${f.status.low ? ", time to buy more" : ""}.`;
  return {
    title: f.eaten ? `You logged ${units(f.eaten, f.unit)} today` : `Did you have any ${f.unit}s today?`,
    body: `${f.eaten ? "Anything to add?" : "Add today's count."} ${left}`,
    url: `/g/${f.groupId}`,
    tag: "daily",
    stock: f.status.stock,
  };
}
