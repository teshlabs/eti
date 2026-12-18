import { describe, expect, it, vi } from "vitest";

vi.mock("../ml-worker.ts?worker", () => ({ default: class {} }));
const { recogniserChoice } = await import("./recognition");

describe("which recogniser runs", () => {
  it("is round 4 by default, round 3 or 2 only when asked, and round 4 when storage is blocked", () => {
    expect(recogniserChoice(null)).toBe("round4");
    expect(recogniserChoice({ getItem: () => null })).toBe("round4");
    expect(recogniserChoice({ getItem: () => "round3" })).toBe("round3");
    expect(recogniserChoice({ getItem: () => "round2" })).toBe("round2");
    expect(recogniserChoice({ getItem: () => "something else" })).toBe("round4");
    expect(recogniserChoice({ getItem: () => { throw new Error("blocked"); } })).toBe("round4");
  });
});
