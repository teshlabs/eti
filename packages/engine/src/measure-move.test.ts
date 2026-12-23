import { describe, expect, it } from "vitest";
import { measureMove, paShareFromMove } from "./measure-move";

/** The room's fall for a PA share p and a main move of n dB: the forward model the measure inverts. */
const fall = (p: number, n: number): number => -10 * Math.log10(1 - p * (1 - Math.pow(10, -n / 10)));

describe("measuring the move", () => {
  it("recovers the PA's share from the room's fall, for any share and move", () => {
    for (const p of [0, 0.1, 0.3, 0.5, 0.8, 1]) {
      for (const n of [2, 3, 6]) expect(paShareFromMove(n, fall(p, n))).toBeCloseTo(p, 10);
    }
  });

  it("says the PA was the problem when the room falls as asked", () => {
    const m = measureMove(3, 90, 87);
    expect(m.verdict).toBe("pa");
    expect(m.paShare).toBeCloseTo(1, 6);
  });

  it("says the stage is the problem when the room barely falls", () => {
    // A PA carrying a quarter of the sound: 3 dB off the main takes only 0.6 dB off the room.
    const m = measureMove(3, 90, 90 - fall(0.25, 3));
    expect(m.verdict).toBe("stage");
    expect(m.paShare).toBeCloseTo(0.25, 6);
  });

  it("calls an even split mixed", () => {
    expect(measureMove(3, 90, 90 - fall(0.55, 3)).verdict).toBe("mixed");
  });

  it("does not read a move too small, or music that rose through the check", () => {
    expect(measureMove(1, 90, 89).verdict).toBe("unclear");
    expect(measureMove(3, 90, 92).verdict).toBe("unclear");
    // The room swinging 4 dB within the before window hides a 3 dB move that seemed to do nothing.
    expect(measureMove(3, 90, 89.8, 4).verdict).toBe("unclear");
  });
});
