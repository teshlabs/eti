import { describe, expect, it } from "vitest";
import { cascadeResponseDb } from "./biquad";
import { weightingDb, weightingSections, createWeightingFilter } from "./weighting";
import { rms, sine } from "./testing";

// Nominal values from IEC 61672-1 table 3. The standard allows +-1 dB or more; the
// formula should land well inside that at every row.
const A_TABLE: Array<[number, number]> = [
  [31.5, -39.4], [63, -26.2], [125, -16.1], [250, -8.6], [500, -3.2],
  [1000, 0], [2000, 1.2], [4000, 1.0], [8000, -1.1], [16000, -6.6],
];
const C_TABLE: Array<[number, number]> = [
  [31.5, -3.0], [63, -0.8], [125, -0.2], [250, 0], [500, 0],
  [1000, 0], [2000, -0.2], [4000, -0.8], [8000, -3.0], [16000, -8.5],
];

describe("weightingDb (analytic)", () => {
  it.each(A_TABLE)("A at %s Hz is about %s dB", (f, want) => {
    expect(weightingDb("A", f)).toBeCloseTo(want, 0);
  });
  it.each(C_TABLE)("C at %s Hz is about %s dB", (f, want) => {
    expect(Math.abs(weightingDb("C", f) - want)).toBeLessThan(0.15);
  });
  it("is exactly 0 at 1 kHz", () => {
    expect(weightingDb("A", 1000)).toBe(0);
    expect(weightingDb("C", 1000)).toBe(0);
  });
});

describe("digital weighting at 48 kHz", () => {
  it.each(["A", "C"] as const)("%s filter response follows the analytic curve", (kind) => {
    const sections = weightingSections(kind, 48000);
    // Tight where the room's energy is, looser as the bilinear transform bends the
    // top end; all inside the IEC 61672 class 1 limits.
    const limits: Array<[number, number]> = [
      [31.5, 0.1], [63, 0.1], [125, 0.1], [250, 0.1], [500, 0.1], [1000, 0.01],
      [2000, 0.15], [4000, 0.4], [8000, 0.7],
    ];
    for (const [f, limit] of limits) {
      expect(Math.abs(cascadeResponseDb(sections, f, 48000) - weightingDb(kind, f))).toBeLessThan(limit);
    }
  });

  it("is exactly 0 dB at 1 kHz", () => {
    expect(cascadeResponseDb(weightingSections("A", 48000), 1000, 48000)).toBeCloseTo(0, 9);
  });

  it("measures the same through real filtering of a sine", () => {
    const filter = createWeightingFilter("A", 48000);
    const x = sine({ sampleRate: 48000, durationSeconds: 1, frequency: 100 });
    const y = new Float32Array(x.length);
    filter.process(x, y);
    // Skip the first 0.2 s while the filter settles.
    const gainDb = 20 * Math.log10(rms(y.subarray(9600)) / rms(x.subarray(9600)));
    expect(gainDb).toBeCloseTo(weightingDb("A", 100), 0);
  });

  it("works at 44.1 kHz too", () => {
    const sections = weightingSections("A", 44100);
    expect(Math.abs(cascadeResponseDb(sections, 100, 44100) - weightingDb("A", 100))).toBeLessThan(0.1);
  });
});
