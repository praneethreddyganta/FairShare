import { describe, expect, it } from "vitest";
import { perDay, stockStatus, unitsLeft } from "./stock";

const NOW = Date.parse("2026-12-31T12:00:00Z");
const ago = (days: number, qty: number) => ({ qty, at: new Date(NOW - days * 86_400_000).toISOString() });

describe("low stock", () => {
  it("falls back to 10 until there are 3 days of history", () => {
    expect(perDay([], NOW)).toBeNull();
    expect(stockStatus(9, [ago(1, 40)], NOW)).toMatchObject({ perDay: null, low: true });
    expect(stockStatus(10, [ago(1, 40)], NOW).low).toBe(false);
  });

  it("then warns below one average day", () => {
    const logs = [ago(4, 10), ago(3, 20), ago(2, 20), ago(1, 10)]; // 60 in 4 days
    expect(perDay(logs, NOW)).toBe(15);
    expect(stockStatus(14, logs, NOW).low).toBe(true);
    expect(stockStatus(15, logs, NOW).low).toBe(false);
  });

  it("only looks at the last 14 days", () => {
    expect(perDay([ago(20, 1000), ago(5, 28)], NOW)).toBe(2);
  });

  it("an empty tray is low even if nobody ate lately", () => {
    expect(stockStatus(0, [ago(20, 5)], NOW).low).toBe(true);
    expect(stockStatus(1, [ago(20, 5)], NOW).low).toBe(false);
  });

  it("stock never goes below zero", () => {
    expect(unitsLeft([{ qty: 5 }], [{ qty: 7 }])).toBe(0);
  });
});
