import { describe, expect, it } from "vitest";
import { computeBalances, roundZeroSum, settle, type Log, type Purchase } from "./balances";

const P = (id: string, qty: number, amount: number, paidBy: string, date: string): Purchase => ({
  id,
  qty,
  amount,
  paidBy,
  date,
});
const L = (id: string, memberId: string, qty: number, at: string): Log => ({ id, memberId, qty, at });

describe("computeBalances", () => {
  it("splits one tray by actual consumption (10/5/2/13 of 30 eggs)", () => {
    // 30 eggs for Rs 240 = Rs 8 each (24000 paise / 30 = 800 each)
    const r = computeBalances(
      [P("p1", 30, 24000, "A", "2026-12-01")],
      [
        L("1", "A", 10, "2026-12-02"),
        L("2", "B", 5, "2026-12-02"),
        L("3", "C", 2, "2026-12-02"),
        L("4", "D", 13, "2026-12-03"),
      ],
    );
    expect(r.cost).toEqual({ A: 8000, B: 4000, C: 1600, D: 10400 });
    expect(r.credit.A).toBe(24000);
    expect(r.net).toEqual({ A: 16000, B: -4000, C: -1600, D: -10400 });
    expect(r.stock).toBe(0);
    expect(Object.values(r.net).reduce((a, b) => a + b, 0)).toBe(0);
  });

  it("leftover eggs stay as stock and payer is only credited for eaten ones", () => {
    const r = computeBalances(
      [P("p1", 30, 24000, "A", "2026-12-01")],
      [L("1", "B", 10, "2026-12-02")],
    );
    expect(r.stock).toBe(20);
    expect(r.credit.A).toBe(8000);
    expect(r.cost.B).toBe(8000);
    expect(r.net).toEqual({ A: 8000, B: -8000 });
  });

  it("prices each egg at the rate of the tray it came from (FIFO)", () => {
    const r = computeBalances(
      [P("p1", 10, 1000, "A", "2026-12-01"), P("p2", 10, 2000, "B", "2026-12-05")],
      [L("1", "C", 15, "2026-12-06")],
    );
    // 10 eggs @100 from A + 5 eggs @200 from B
    expect(r.cost.C).toBe(2000);
    expect(r.credit).toMatchObject({ A: 1000, B: 1000 });
    expect(r.stock).toBe(5);
    expect(r.remaining).toEqual({ p1: 0, p2: 5 });
  });

  it("an entry spanning two trays is split across them", () => {
    const r = computeBalances(
      [P("p1", 5, 500, "A", "2026-12-01"), P("p2", 5, 1000, "A", "2026-12-02")],
      [L("1", "B", 7, "2026-12-03")],
    );
    expect(r.cost.B).toBe(500 + 2 * 200);
  });

  it("eggs eaten before any purchase is entered are uncovered and cost nothing yet", () => {
    const r = computeBalances([], [L("1", "A", 4, "2026-12-01")]);
    expect(r.uncovered).toBe(4);
    expect(r.cost.A).toBe(0);
    expect(r.transfers).toEqual([]);
  });

  it("adding a purchase later covers earlier uncovered eggs", () => {
    const logs = [L("1", "A", 4, "2026-12-01")];
    const r = computeBalances([P("p1", 10, 1000, "B", "2026-12-02")], logs);
    expect(r.uncovered).toBe(0);
    expect(r.cost.A).toBe(400);
    expect(r.stock).toBe(6);
  });

  it("net always sums to exactly zero with awkward prices", () => {
    const r = computeBalances(
      [P("p1", 30, 23333, "A", "2026-12-01"), P("p2", 12, 9999, "B", "2026-12-04")],
      [
        L("1", "A", 7, "2026-12-02"),
        L("2", "B", 11, "2026-12-02"),
        L("3", "C", 13, "2026-12-03"),
        L("4", "D", 9, "2026-12-05"),
      ],
    );
    expect(Object.values(r.net).reduce((a, b) => a + b, 0)).toBe(0);
    const paid = r.transfers.reduce((s, t) => s + t.amount, 0);
    const owed = Object.values(r.net).filter((v) => v > 0).reduce((a, b) => a + b, 0);
    expect(paid).toBe(owed);
  });

  it("ignores zero-qty entries", () => {
    const r = computeBalances([P("p1", 0, 0, "A", "2026-12-01")], [L("1", "A", 0, "2026-12-01")]);
    expect(r.stock).toBe(0);
    expect(r.uncovered).toBe(0);
  });
});

describe("settle / roundZeroSum", () => {
  it("settles with at most n-1 transfers", () => {
    const t = settle({ A: 1000, B: -300, C: -400, D: -300 });
    expect(t.length).toBeLessThanOrEqual(3);
    expect(t.every((x) => x.to === "A")).toBe(true);
  });
  it("roundZeroSum keeps the total at 0", () => {
    const r = roundZeroSum({ A: 33.4, B: 33.3, C: -66.7 });
    expect(r.A + r.B + r.C).toBe(0);
  });
});
