import { describe, expect, it } from "vitest";
import { BUDGET, describeSpeed } from "./speed-test";

describe("describeSpeed", () => {
  it("says inside the budget when it is", () => {
    expect(describeSpeed({ sampleRate: 48000, audioSeconds: 10, cost: 0.123 })).toBe("12.3% of real time at 48000 Hz. Inside the 30% budget.");
  });
  it("says over the budget when it is", () => {
    expect(describeSpeed({ sampleRate: 48000, audioSeconds: 10, cost: 0.4 })).toContain("Over the 30% budget");
  });
  it("uses the plan's 30%", () => {
    expect(BUDGET).toBe(0.3);
  });
});
