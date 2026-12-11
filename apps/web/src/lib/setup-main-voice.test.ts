import { describe, expect, it } from "vitest";
import { countOf, defaultInputs, withCount } from "./setup";

describe("the main voice", () => {
  it("is always exactly one input: it cannot be removed or counted past one", () => {
    const base = defaultInputs();
    expect(countOf(withCount(base, "main-voice", 0), "main-voice")).toBe(1);
    expect(countOf(withCount(base, "main-voice", 5), "main-voice")).toBe(1);
  });
});
