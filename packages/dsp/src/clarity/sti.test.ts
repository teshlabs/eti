import { describe, expect, it } from "vitest";
import { MODULATION_HZ, modulationDepth, sti } from "./sti";

const flat = (rt: number): number[] => new Array<number>(7).fill(rt);

/**
 * Hand calculation for a room with one RT60 in every band and no noise. The band weights add to
 * 1.381 and the cross-band terms to 0.381, so with equal bands the index is the mean transmission
 * index of the fourteen modulation frequencies.
 */
function byHand(rt: number): number {
  let sum = 0;
  for (const f of MODULATION_HZ) {
    const m = 1 / Math.sqrt(1 + Math.pow((2 * Math.PI * f * rt) / 13.8, 2));
    sum += (Math.min(15, Math.max(-15, 10 * Math.log10(m / (1 - m)))) + 15) / 30;
  }
  return sum / 14;
}

describe("speech transmission index", () => {
  it("is 1 in a dead room with no noise", () => {
    expect(sti({ rt60Seconds: flat(0), snrDb: 40 })).toBeCloseTo(1, 2);
  });

  it("is 0.5 for steady noise at 0 dB with no echo (modulation depth 0.5 is a 0 dB apparent ratio)", () => {
    expect(sti({ rt60Seconds: flat(0), snrDb: 0 })).toBeCloseTo(0.5, 3);
  });

  it("is 1 when the speech is 15 dB or more over the noise, with no echo", () => {
    expect(sti({ rt60Seconds: flat(0), snrDb: 15 })).toBeCloseTo(1, 3);
  });

  it("matches the hand calculation for echoing rooms without noise, within 0.05", () => {
    for (const rt of [0.4, 0.8, 1.2, 2, 3.5]) {
      expect(Math.abs(sti({ rt60Seconds: flat(rt), snrDb: 60 }) - byHand(rt))).toBeLessThan(0.05);
    }
  });

  it("matches a known combination: 1 s echo and 0 dB noise", () => {
    // Depth at 4 Hz for 1 s: 1/sqrt(1+(2*pi*4/13.8)^2) = 0.481, times 0.5 for the noise = 0.2406, a -5.0 dB apparent ratio.
    const m = modulationDepth(1, 0, 4);
    expect(m).toBeCloseTo(0.2406, 3);
    expect(10 * Math.log10(m / (1 - m))).toBeCloseTo(-5.0, 1);
  });

  it("falls as the echo grows and as the noise rises", () => {
    expect(sti({ rt60Seconds: flat(0.5), snrDb: 30 })).toBeGreaterThan(sti({ rt60Seconds: flat(2), snrDb: 30 }));
    expect(sti({ rt60Seconds: flat(1), snrDb: 20 })).toBeGreaterThan(sti({ rt60Seconds: flat(1), snrDb: 3 }));
  });

  it("takes a different ratio per band, and rejects the wrong number of bands", () => {
    expect(sti({ rt60Seconds: flat(1), snrDb: [20, 20, 20, 20, 20, 20, -10] })).toBeLessThan(sti({ rt60Seconds: flat(1), snrDb: 20 }));
    expect(() => sti({ rt60Seconds: [1, 1], snrDb: 10 })).toThrow();
  });
});
