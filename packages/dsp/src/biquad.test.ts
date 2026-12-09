import { describe, expect, it } from "vitest";
import { cascadeResponseDb, createBiquad, highpassSection, lowpassSection } from "./biquad";
import { rms, sine } from "./testing";

const SR = 48000;

describe("lowpassSection and highpassSection", () => {
  it("are 3 dB down at the corner", () => {
    expect(cascadeResponseDb([lowpassSection(1000, SR)], 1000, SR)).toBeCloseTo(-3.01, 1);
    expect(cascadeResponseDb([highpassSection(1000, SR)], 1000, SR)).toBeCloseTo(-3.01, 1);
  });

  it("pass the right side and stop the wrong side at 12 dB per octave", () => {
    const lp = [lowpassSection(1000, SR)];
    expect(cascadeResponseDb(lp, 50, SR)).toBeCloseTo(0, 2);
    // Two octaves above the corner: about -24 dB for a second-order filter.
    expect(cascadeResponseDb(lp, 4000, SR)).toBeLessThan(-22);
    const hp = [highpassSection(1000, SR)];
    expect(cascadeResponseDb(hp, 15000, SR)).toBeCloseTo(0, 1);
    expect(cascadeResponseDb(hp, 250, SR)).toBeLessThan(-22);
  });

  it("agree with real filtering of a sine", () => {
    const f = createBiquad(lowpassSection(500, SR));
    const x = sine({ sampleRate: SR, durationSeconds: 1, frequency: 2000 });
    const y = new Float32Array(x.length);
    f.process(x, y);
    const measured = 20 * Math.log10(rms(y.subarray(4800)) / rms(x.subarray(4800)));
    expect(measured).toBeCloseTo(cascadeResponseDb([lowpassSection(500, SR)], 2000, SR), 1);
  });

  it("reject a corner at or above Nyquist", () => {
    expect(() => lowpassSection(24000, SR)).toThrow(RangeError);
    expect(() => highpassSection(0, SR)).toThrow(RangeError);
  });
});
