import { describe, expect, it } from "vitest";
import { toMinor } from "./format";

describe("toMinor", () => {
  it("rejects a blank price instead of reading it as free", () => {
    expect(toMinor("")).toBeNull();
    expect(toMinor("   ")).toBeNull();
  });

  it("still accepts an explicit zero and decimals", () => {
    expect(toMinor("0")).toBe(0);
    expect(toMinor(" 240.5 ")).toBe(24050);
  });
});
