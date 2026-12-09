import { describe, expect, it } from "vitest";
import { createLeqMeter } from "./leq";
import { weightingDb } from "./weighting";
import { sine } from "./testing";

/**
 * A steady segment at a given RMS level. A constant (DC) value has exactly that RMS with
 * no ripple between seconds, and at a low sample rate an hour costs almost nothing.
 * Only valid for the unweighted meter, since a weighting filter would remove DC.
 */
function level(meter: ReturnType<typeof createLeqMeter>, sampleRate: number, seconds: number, dbfs: number): void {
  const block = new Float32Array(sampleRate).fill(Math.pow(10, dbfs / 20));
  for (let s = 0; s < seconds; s++) meter.push(block);
}

const dbMean = (parts: Array<[seconds: number, db: number]>): number => {
  const total = parts.reduce((n, [s]) => n + s, 0);
  return 10 * Math.log10(parts.reduce((e, [s, db]) => e + (s / total) * Math.pow(10, db / 10), 0));
};

describe("Leq meter, unweighted", () => {
  const SR = 100;

  it("reads a steady level the same over every window", () => {
    const m = createLeqMeter({ sampleRate: SR, weighting: "Z" });
    level(m, SR, 4000, -20);
    const l = m.levels();
    for (const v of [l.leq1, l.leq10, l.leq60]) expect(v).toBeCloseTo(-20, 6);
  });

  it("averages energy, not decibels: equal time at -10 and -40 reads -13, not -25", () => {
    const m = createLeqMeter({ sampleRate: SR, weighting: "Z" });
    level(m, SR, 30, -10);
    level(m, SR, 30, -40);
    expect(m.levels().leq1).toBeCloseTo(dbMean([[30, -10], [30, -40]]), 6);
    expect(m.levels().leq1).toBeCloseTo(-13.01, 1);
  });

  it("windows differ as they should: the last minute, ten minutes and hour of a changing service", () => {
    const m = createLeqMeter({ sampleRate: SR, weighting: "Z" });
    level(m, SR, 3000, -30); // 50 min quiet
    level(m, SR, 540, -20); // 9 min moderate
    level(m, SR, 60, -10); // last minute loud
    const l = m.levels();
    expect(l.leq1).toBeCloseTo(-10, 4);
    expect(l.leq10).toBeCloseTo(dbMean([[540, -20], [60, -10]]), 4);
    expect(l.leq60).toBeCloseTo(dbMean([[3000, -30], [540, -20], [60, -10]]), 4);
  });

  it("forgets what is older than an hour", () => {
    const m = createLeqMeter({ sampleRate: SR, weighting: "Z" });
    level(m, SR, 1800, -5); // loud, then pushed out of the window
    level(m, SR, 3600, -30);
    expect(m.levels().leq60).toBeCloseTo(-30, 6);
    expect(m.levels().coveredSeconds).toBe(3600);
  });

  it("with less sound than a window, averages what there is", () => {
    const m = createLeqMeter({ sampleRate: SR, weighting: "Z" });
    level(m, SR, 20, -20);
    expect(m.levels().leq60).toBeCloseTo(-20, 6);
    expect(m.levels().coveredSeconds).toBe(20);
  });

  it("counts a partial second at its true length", () => {
    const m = createLeqMeter({ sampleRate: SR, weighting: "Z" });
    level(m, SR, 10, -20);
    m.push(new Float32Array(SR / 2).fill(Math.pow(10, -10 / 20)));
    expect(m.levels().coveredSeconds).toBeCloseTo(10.5, 9);
    expect(m.levels().leq1).toBeCloseTo(dbMean([[10, -20], [0.5, -10]]), 6);
  });

  it("is negative infinity before any sound and in silence", () => {
    const m = createLeqMeter({ sampleRate: SR, weighting: "Z" });
    expect(m.levels().leq1).toBe(Number.NEGATIVE_INFINITY);
    level(m, SR, 5, -200);
    m.push(new Float32Array(SR * 5));
    expect(m.levels().leq1).toBeLessThan(-190);
  });

  it("gives the same answer however the input is cut into blocks", () => {
    const x = Float32Array.from({ length: SR * 90 }, (_, i) => 0.3 * Math.sin(i * 0.37));
    const whole = createLeqMeter({ sampleRate: SR, weighting: "Z" });
    whole.push(x);
    const cut = createLeqMeter({ sampleRate: SR, weighting: "Z" });
    for (let i = 0; i < x.length; i += 77) cut.push(x.subarray(i, i + 77));
    expect(cut.levels().leq1).toBeCloseTo(whole.levels().leq1, 9);
  });

  it("reset empties it", () => {
    const m = createLeqMeter({ sampleRate: SR, weighting: "Z" });
    level(m, SR, 30, -20);
    m.reset();
    expect(m.levels().coveredSeconds).toBe(0);
    expect(m.levels().leq1).toBe(Number.NEGATIVE_INFINITY);
  });

  it("rejects a bad sample rate", () => {
    expect(() => createLeqMeter({ sampleRate: 0, weighting: "Z" })).toThrow(RangeError);
  });
});

describe("Leq meter, weighted", () => {
  const SR = 48000;
  const tone = (frequency: number): Float32Array =>
    sine({ sampleRate: SR, durationSeconds: 5, frequency, amplitude: 0.5 });

  it.each(["A", "C"] as const)("%s weighting lowers a 100 Hz tone by the standard's amount", (kind) => {
    const m = createLeqMeter({ sampleRate: SR, weighting: kind });
    m.push(tone(100));
    // -9.03 dBFS for a 0.5 sine, plus the weighting at 100 Hz. The first fraction of a
    // second is the filter settling, so allow a little.
    expect(m.levels().leq1).toBeCloseTo(-9.03 + weightingDb(kind, 100), 0);
  });

  it("A weighting leaves a 1 kHz tone at its unweighted level", () => {
    const m = createLeqMeter({ sampleRate: SR, weighting: "A" });
    m.push(tone(1000));
    expect(m.levels().leq1).toBeCloseTo(-9.03, 1);
  });

  it("a bass-heavy tone reads much higher in C than in A", () => {
    const a = createLeqMeter({ sampleRate: SR, weighting: "A" });
    const c = createLeqMeter({ sampleRate: SR, weighting: "C" });
    a.push(tone(50));
    c.push(tone(50));
    expect(c.levels().leq1 - a.levels().leq1).toBeGreaterThan(20);
  });
});
