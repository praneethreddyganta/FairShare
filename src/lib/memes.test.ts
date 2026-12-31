import { describe, expect, it } from "vitest";
import { memeLine, momentFor, weekMoment } from "./memes";

describe("memes", () => {
  it("says nothing unless switched on", () => {
    expect(memeLine("off", "few", 1, "a")).toBeNull();
    expect(memeLine(undefined, "few", 1, "a")).toBeNull();
  });
  it("picks by amount and fills the count, in English letters", () => {
    expect([1, 2, 3, 5, 6].map(momentFor)).toEqual(["few", "few", "some", "some", "many"]);
    for (const lang of ["te", "en", "hi"] as const) {
      for (const m of ["few", "some", "many", "missing", "weekMore", "weekLess"] as const) {
        const line = memeLine(lang, m, 7, "x")!;
        expect(line).not.toContain("{n}");
        expect(line).toMatch(/^[\x20-\x7e]+$/);
      }
    }
  });
  it("compares the last two weeks", () => {
    const now = Date.parse("2026-12-31T12:00:00Z");
    const log = (daysAgo: number, qty: number) => ({ memberId: "a", qty, at: new Date(now - daysAgo * 86_400_000).toISOString() });
    expect(weekMoment([log(1, 24), log(9, 16)], "a", now)).toEqual({ moment: "weekMore", week: 24 });
    expect(weekMoment([log(1, 4), log(9, 16)], "a", now)?.moment).toBe("weekLess");
    expect(weekMoment([log(1, 4)], "a", now)).toBeNull();
  });
});
