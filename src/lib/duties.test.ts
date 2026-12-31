import { describe, expect, it } from "vitest";
import { onDuty, turnOrder } from "./duties";

const all = new Set(["a", "b", "c"]);
const duty = (mode: "fixed" | "weekly" | "daily") => ({ mode, member_ids: ["a", "b", "c"], start_on: "2026-12-31" }); // a Thursday

describe("duties", () => {
  it("fixed stays with one person", () => expect(onDuty(duty("fixed"), "2027-03-01", all)).toBe("a"));
  it("daily moves on each day", () => {
    expect(["2026-12-31", "2027-01-01", "2027-01-02", "2027-01-03", "2026-12-30"].map((d) => onDuty(duty("daily"), d, all))).toEqual(["a", "b", "c", "a", "c"]);
  });
  it("weekly moves on Monday", () => {
    expect(onDuty(duty("weekly"), "2027-01-03", all)).toBe("a");
    expect(onDuty(duty("weekly"), "2027-01-04", all)).toBe("b");
    expect(onDuty(duty("weekly"), "2027-01-18", all)).toBe("a");
  });
  it("skips people who left", () => {
    expect(onDuty(duty("fixed"), "2026-12-31", new Set(["b", "c"]))).toBe("b");
    expect(onDuty(duty("daily"), "2026-12-31", new Set())).toBeNull();
  });
  it("starts the turn order with the chosen person", () => {
    expect(turnOrder(["a", "b", "c"], new Set(["a", "c"]), "c")).toEqual(["c", "a"]);
  });
});
