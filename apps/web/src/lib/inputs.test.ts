import { describe, expect, it } from "vitest";
import { MAX_COUNT, nextChipCount } from "./inputs";

describe("nextChipCount", () => {
  it("adds one", () => {
    expect(nextChipCount(0)).toBe(1);
    expect(nextChipCount(3)).toBe(4);
  });
  it("goes back to 0 once at the maximum", () => {
    expect(nextChipCount(MAX_COUNT)).toBe(0);
  });
});
