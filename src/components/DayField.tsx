import { input, label } from "./ui";

/** yyyy-mm-dd in the phone's own time zone */
const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const today = () => ymd(new Date());

/** today keeps the database's "now"; an earlier day is saved at noon of that day */
export const atDay = <K extends string>(key: K, day: string): { [P in K]?: string } =>
  (!day || day >= today() ? {} : { [key]: new Date(`${day}T12:00:00`).toISOString() }) as { [P in K]?: string };

export default function DayField({ label: text, value, onChange }: { label: string; value: string; onChange: (day: string) => void }) {
  return (
    <label className="block space-y-1">
      <span className={label}>{text}</span>
      <input type="date" value={value} max={today()} required onChange={(e) => onChange(e.target.value)} className={`${input} w-full`} />
    </label>
  );
}
