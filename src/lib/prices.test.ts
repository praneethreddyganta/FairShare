import { describe, expect, it } from "vitest";
import { pricePoints, priceTrend, spentInMonth } from "./prices";

const B = (id: string, qty: number, amount: number, at: string) => ({ id, qty, amount, at });

describe("prices", () => {
  it("compares price per unit, not totals, in date order", () => {
    const p = pricePoints([B("b", 12, 9600, "2026-12-05"), B("a", 30, 21000, "2026-12-01"), B("free", 6, 0, "2026-12-06")]);
    expect(p.map((x) => [x.id, x.unit, x.change])).toEqual([
      ["a", 700, null],
      ["b", 800, 100],
    ]);
  });

  it("calls rising, falling and steady against recent purchases", () => {
    const at = (unit: number, i: number) => B(String(i), 10, unit * 10, `2026-12-0${i + 1}`);
    const dir = (...units: number[]) => priceTrend(pricePoints(units.map(at)))?.dir;
    expect(dir(700)).toBeUndefined();
    expect(dir(700, 700, 800)).toBe("up");
    expect(dir(800, 800, 700)).toBe("down");
    expect(dir(700, 700, 705)).toBe("steady");
    expect(dir(100, 700, 700, 700, 700)).toBe("steady"); // only the last three count
  });

  it("adds up a calendar month", () => {
    const now = new Date(2026, 0, 15);
    const buys = [B("a", 1, 100, new Date(2026, 0, 1).toISOString()), B("b", 1, 50, new Date(2025, 11, 31).toISOString())];
    expect(spentInMonth(buys, 0, now)).toBe(100);
    expect(spentInMonth(buys, -1, now)).toBe(50);
  });
});
