import { describe, expect, it } from "vitest";
import { formatLevel } from "./format";

describe("formatLevel", () => {
  it("reads like -18 dBFS", () => {
    expect(formatLevel(-18.2)).toBe("-18 dBFS");
    expect(formatLevel(-17.6)).toBe("-18 dBFS");
  });
  it("is null for silence or no value", () => {
    expect(formatLevel(null)).toBeNull();
    expect(formatLevel(Number.NEGATIVE_INFINITY)).toBeNull();
  });
});
