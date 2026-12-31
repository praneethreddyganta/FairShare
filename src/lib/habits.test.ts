import { describe, expect, it } from "vitest";
import { quickAmounts } from "./habits";

const L = (memberId: string, qty: number, at: string) => ({ memberId, qty, at });

describe("quickAmounts", () => {
  it("starts with 1, 2, 3", () => {
    expect(quickAmounts("A", [])).toEqual({ amounts: [1, 2, 3], usual: null });
  });

  it("puts a person's usual six on a button at once", () => {
    const r = quickAmounts("A", [L("A", 6, "2026-12-01"), L("A", 6, "2026-12-02"), L("A", 4, "2026-12-03")]);
    expect(r).toEqual({ amounts: [1, 4, 6], usual: 6 });
  });

  it("uses the flat's amounts for someone new, without calling them usual", () => {
    expect(quickAmounts("B", [L("A", 6, "2026-12-01")])).toEqual({ amounts: [1, 2, 6], usual: null });
  });

  it("a tie goes to the more recent amount", () => {
    expect(quickAmounts("A", [L("A", 2, "2026-12-01"), L("A", 5, "2026-12-02")]).usual).toBe(5);
  });
});
