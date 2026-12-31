// Who has a duty on a given day. Pure functions, no I/O. Days are "yyyy-mm-dd".
import type { Duty } from "./types";

const DAY = 86_400_000;
const dayNumber = (d: string) => Math.floor(Date.parse(`${d}T00:00:00Z`) / DAY);
/** weeks turn over on Monday; 1970-01-01 was a Thursday */
const weekNumber = (d: string) => Math.floor((dayNumber(d) + 3) / 7);

/** the member whose turn it is, skipping anyone who has left; null when nobody is left */
export function onDuty(duty: Pick<Duty, "mode" | "member_ids" | "start_on">, day: string, active: Set<string>): string | null {
  const people = duty.member_ids.filter((id) => active.has(id));
  if (!people.length) return null;
  if (duty.mode === "fixed") return people[0];
  const turns = duty.mode === "daily" ? dayNumber(day) - dayNumber(duty.start_on) : weekNumber(day) - weekNumber(duty.start_on);
  return people[((turns % people.length) + people.length) % people.length];
}

/** turn order that gives `first` the duty now and then follows the order of `all` */
export function turnOrder(all: string[], chosen: Set<string>, first: string): string[] {
  const list = all.filter((id) => chosen.has(id) || id === first);
  const i = list.indexOf(first);
  return [...list.slice(i), ...list.slice(0, i)];
}
