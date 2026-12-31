"use client";

import { useMemo, useState } from "react";
import { money } from "@/lib/format";
import { priceTrend, pricePoints, spentInMonth, type PricePoint } from "@/lib/prices";
import { card, label } from "./ui";
import type { GroupData } from "./GroupApp";

const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short" });

export default function PricesTab({ data }: { data: GroupData }) {
  const { group, members, item, allPurchases } = data;
  const cur = group.currency;
  const buys = useMemo(
    () => allPurchases.filter((p) => !p.deleted_at && !p.carried).map((p) => ({ id: p.id, qty: p.qty, amount: p.amount, at: p.purchased_at })),
    [allPurchases],
  );
  const points = useMemo(() => pricePoints(buys), [buys]);
  const trend = priceTrend(points);
  const latest = points.at(-1);
  const payer = (id: string) => {
    const p = allPurchases.find((x) => x.id === id);
    return members.find((m) => m.id === p?.paid_by)?.display_name ?? "?";
  };
  const per = (unit: number) => money(Math.round(unit), cur);

  if (!latest) {
    return (
      <div className={card}>
        <p className="font-semibold">No prices yet</p>
        <p className="mt-1 text-stone-500">Add a purchase on the Log tab and its price per {item.unit} shows up here.</p>
      </div>
    );
  }

  const cheapest = points.reduce((a, b) => (b.unit < a.unit ? b : a));
  const totalQty = points.reduce((s, p) => s + p.qty, 0);
  const average = points.reduce((s, p) => s + p.amount, 0) / totalQty;

  return (
    <div className="space-y-4">
      <div className={card}>
        <p className={label}>Price per {item.unit}</p>
        <p className="mt-1 text-4xl font-bold">{per(latest.unit)}</p>
        {trend ? (
          <p className="mt-1 text-sm">
            <b className={trend.dir === "up" ? "text-red-600 dark:text-red-400" : trend.dir === "down" ? "text-green-700 dark:text-green-400" : ""}>
              {trend.dir === "up" ? "▲ Rising" : trend.dir === "down" ? "▼ Falling" : "Steady"}
            </b>{" "}
            <span className="text-stone-500">
              {trend.dir === "steady"
                ? `close to your recent ${per(trend.usual)}`
                : `${Math.abs(Math.round(trend.pct))}% ${trend.dir === "up" ? "above" : "below"} your recent ${per(trend.usual)}`}
            </span>
          </p>
        ) : (
          <p className="mt-1 text-sm text-stone-500">One more purchase and you will see if prices are going up or down.</p>
        )}
        {points.length > 1 && <PriceChart points={points.slice(-20)} per={per} unit={item.unit} />}
      </div>

      <div className="grid grid-cols-2 gap-3">
        <Stat name="Spent this month" value={money(spentInMonth(buys), cur)} />
        <Stat name="Spent last month" value={money(spentInMonth(buys, -1), cur)} />
        <Stat name={`Average per ${item.unit}`} value={per(average)} />
        <Stat name="Cheapest" value={per(cheapest.unit)} note={day(cheapest.at)} />
      </div>

      <div className={card}>
        <p className={label}>Every purchase</p>
        <ul className="mt-2">
          {[...points].reverse().map((p) => (
            <li key={p.id} className="flex items-center justify-between gap-3 border-t border-stone-100 py-2 first:border-0 dark:border-stone-800">
              <div>
                <p>
                  {p.qty} for {money(p.amount, cur)}
                </p>
                <p className="text-xs text-stone-500">
                  {day(p.at)} · {payer(p.id)} paid
                </p>
              </div>
              <div className="text-right tabular-nums">
                <p className="font-semibold">{per(p.unit)}</p>
                <Change value={p.change} cur={cur} />
              </div>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function Stat({ name, value, note }: { name: string; value: string; note?: string }) {
  return (
    <div className={card}>
      <p className="text-xs text-stone-500">{name}</p>
      <p className="mt-1 text-xl font-bold">{value}</p>
      {note && <p className="text-xs text-stone-500">{note}</p>}
    </div>
  );
}

function Change({ value, cur }: { value: number | null; cur: string }) {
  if (value === null) return <p className="text-xs text-stone-500">first</p>;
  const v = Math.round(value);
  if (v === 0) return <p className="text-xs text-stone-500">same</p>;
  return (
    <p className={`text-xs ${v > 0 ? "text-red-600 dark:text-red-400" : "text-green-700 dark:text-green-400"}`}>
      {v > 0 ? "▲" : "▼"} {money(Math.abs(v), cur)}
    </p>
  );
}

const W = 340;
const H = 150;
const PAD = { left: 40, right: 12, top: 12, bottom: 22 };

/** Round axis steps (1, 2 or 5 times a power of ten) that cover min..max. */
function ticks(min: number, max: number): number[] {
  const raw = (max - min || max * 0.2 || 1) / 3;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((m) => m * pow).find((s) => s >= raw)!;
  const out: number[] = [];
  for (let v = Math.floor(min / step) * step; v < max + step; v += step) out.push(v);
  return out;
}

function PriceChart({ points, per, unit }: { points: PricePoint[]; per: (u: number) => string; unit: string }) {
  const [picked, setPicked] = useState<string | null>(null);
  const shown = points.find((p) => p.id === picked) ?? points[points.length - 1];
  const prices = points.map((p) => p.unit);
  const axis = ticks(Math.min(...prices), Math.max(...prices));
  const lo = axis[0];
  const hi = axis[axis.length - 1];
  // evenly spaced: two trays bought the same week should not sit on top of each other
  const x = (i: number) => PAD.left + (i * (W - PAD.left - PAD.right)) / (points.length - 1);
  const y = (v: number) => PAD.top + ((hi - v) * (H - PAD.top - PAD.bottom)) / (hi - lo);
  const at = points.indexOf(shown);
  const band = (W - PAD.left - PAD.right) / (points.length - 1);

  return (
    <figure className="mt-4">
      <figcaption aria-live="polite" className="text-sm">
        <b>{per(shown.unit)}</b>{" "}
        <span className="text-stone-500">
          on {day(shown.at)}, {shown.qty} {unit}s
        </span>
      </figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} className="mt-1 w-full" role="group" aria-label={`Price per ${unit} for the last ${points.length} purchases`}>
        {axis.map((v) => (
          <g key={v}>
            <line x1={PAD.left} x2={W - PAD.right} y1={y(v)} y2={y(v)} className="stroke-stone-200 dark:stroke-stone-800" />
            <text x={PAD.left - 6} y={y(v) + 3.5} textAnchor="end" className="fill-stone-500 text-[10px] tabular-nums">
              {per(v)}
            </text>
          </g>
        ))}
        <line x1={x(at)} x2={x(at)} y1={PAD.top} y2={H - PAD.bottom} className="stroke-stone-400" />
        <polyline
          points={points.map((p, i) => `${x(i)},${y(p.unit)}`).join(" ")}
          fill="none"
          strokeWidth={2}
          strokeLinejoin="round"
          strokeLinecap="round"
          className="stroke-amber-700 dark:stroke-amber-600"
        />
        {points.map((p, i) => (
          <circle
            key={p.id}
            cx={x(i)}
            cy={y(p.unit)}
            r={p === shown ? 6 : 4}
            strokeWidth={2}
            className="fill-amber-700 stroke-white dark:fill-amber-600 dark:stroke-stone-900"
          />
        ))}
        <text x={PAD.left} y={H - 6} className="fill-stone-500 text-[10px]">
          {day(points[0].at)}
        </text>
        <text x={W - PAD.right} y={H - 6} textAnchor="end" className="fill-stone-500 text-[10px]">
          {day(points[points.length - 1].at)}
        </text>
        {points.map((p, i) => (
          <rect
            key={p.id}
            x={x(i) - band / 2}
            y={0}
            width={band}
            height={H}
            fill="transparent"
            tabIndex={0}
            role="button"
            aria-label={`${day(p.at)}: ${per(p.unit)}`}
            onPointerEnter={() => setPicked(p.id)}
            onFocus={() => setPicked(p.id)}
            onClick={() => setPicked(p.id)}
            className="cursor-pointer outline-none"
          />
        ))}
      </svg>
    </figure>
  );
}
