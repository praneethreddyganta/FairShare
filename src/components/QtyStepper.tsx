"use client";

import { input } from "./ui";

/** Number field with − and + either side. Holds text so it can be empty while typing. */
export default function QtyStepper({ value, onChange, max }: { value: string; onChange: (v: string) => void; max: number }) {
  const n = Number.parseInt(value, 10) || 0;
  const step = "h-14 w-14 shrink-0 rounded-2xl border border-stone-300 text-2xl font-bold active:scale-95 dark:border-stone-700";
  return (
    <div className="flex items-center gap-3">
      <button type="button" aria-label="One less" disabled={n <= 1} onClick={() => onChange(String(n - 1))} className={step}>
        −
      </button>
      <input
        aria-label="How many"
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, ""))}
        onFocus={(e) => e.target.select()}
        inputMode="numeric"
        className={`${input} h-14 w-full text-center text-3xl font-bold`}
      />
      <button type="button" aria-label="One more" disabled={n >= max} onClick={() => onChange(String(n + 1))} className={step}>
        +
      </button>
    </div>
  );
}
