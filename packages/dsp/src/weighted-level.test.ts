import { describe, expect, it } from "vitest";
import { createWeightedLevelMeter } from "./weighted-level";
import { sine } from "./testing";
import { weightingDb } from "./weighting";

const SR = 48000;

describe("weighted level meter", () => {
  it("reads a steady sine at its RMS level", () => {
    const m = createWeightedLevelMeter({ sampleRate: SR, weighting: "Z", timeConstantSeconds: 1 });
    m.push(sine({ sampleRate: SR, durationSeconds: 6, frequency: 1000, amplitude: 0.5 }));
    expect(m.levelDb()).toBeCloseTo(-9.03, 1);
  });

  it("follows a step in energy by 63% of the way in one time constant", () => {
    const m = createWeightedLevelMeter({ sampleRate: SR, weighting: "Z", timeConstantSeconds: 1 });
    m.push(new Float32Array(SR).fill(0.01));
    m.push(new Float32Array(SR).fill(1)); // 1 s at the new level
    const quiet = 1e-4;
    const expected = 10 * Math.log10(quiet + (1 - quiet) * (1 - Math.exp(-1)));
    expect(m.levelDb()).toBeCloseTo(expected, 1);
  });

  it("is faster with a shorter time constant", () => {
    const slow = createWeightedLevelMeter({ sampleRate: SR, weighting: "Z", timeConstantSeconds: 1 });
    const fast = createWeightedLevelMeter({ sampleRate: SR, weighting: "Z", timeConstantSeconds: 0.125 });
    for (const m of [slow, fast]) {
      m.push(new Float32Array(SR).fill(0.01));
      m.push(new Float32Array(SR / 4).fill(1));
    }
    expect(fast.levelDb()).toBeGreaterThan(slow.levelDb() + 5);
  });

  it("applies A weighting", () => {
    const m = createWeightedLevelMeter({ sampleRate: SR, weighting: "A", timeConstantSeconds: 1 });
    m.push(sine({ sampleRate: SR, durationSeconds: 6, frequency: 100, amplitude: 0.5 }));
    expect(m.levelDb()).toBeCloseTo(-9.03 + weightingDb("A", 100), 0);
  });

  it("gives the same result however the input is cut into blocks", () => {
    const x = sine({ sampleRate: SR, durationSeconds: 1, frequency: 440, amplitude: 0.3 });
    const whole = createWeightedLevelMeter({ sampleRate: SR, weighting: "A", timeConstantSeconds: 0.125 });
    whole.push(x);
    const cut = createWeightedLevelMeter({ sampleRate: SR, weighting: "A", timeConstantSeconds: 0.125 });
    for (let i = 0; i < x.length; i += 128) cut.push(x.subarray(i, i + 128));
    expect(cut.levelDb()).toBeCloseTo(whole.levelDb(), 9);
  });

  it("is negative infinity for silence and before any sound, and reset clears it", () => {
    const m = createWeightedLevelMeter({ sampleRate: SR, weighting: "Z", timeConstantSeconds: 1 });
    expect(m.levelDb()).toBe(Number.NEGATIVE_INFINITY);
    m.push(new Float32Array(SR));
    expect(m.levelDb()).toBe(Number.NEGATIVE_INFINITY);
    m.push(new Float32Array(SR).fill(0.5));
    m.reset();
    expect(m.levelDb()).toBe(Number.NEGATIVE_INFINITY);
  });

  it("rejects bad options", () => {
    expect(() => createWeightedLevelMeter({ sampleRate: SR, weighting: "Z", timeConstantSeconds: 0 })).toThrow(RangeError);
  });
});
