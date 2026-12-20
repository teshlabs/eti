import { describe, expect, it } from "vitest";
import type { SpectralPeak } from "./peaks";
import { createFeedbackTracker } from "./tracker";

const DT = 0.02;
const BIN = 5.86;

const peak = (frequency: number, levelDb: number, over: Partial<SpectralPeak> = {}): SpectralPeak => ({
  bin: Math.round(frequency / BIN),
  frequency,
  levelDb,
  peakToAverageDb: 40,
  peakToNeighbourDb: 40,
  peakToHarmonicDb: 40,
  ...over,
});

const make = () => createFeedbackTracker({ frameIntervalSeconds: DT, binWidthHz: BIN });

/** Feed `seconds` of a tone whose level is a function of time since the start. */
function run(
  tracker: ReturnType<typeof make>,
  seconds: number,
  level: (t: number) => number,
  over: Partial<SpectralPeak> = {},
  frequency = 1000,
) {
  const reports = [];
  for (let i = 0; i < Math.round(seconds / DT); i++) reports.push(tracker.update([peak(frequency, level(i * DT), over)]));
  return reports;
}

describe("feedback tracker", () => {
  it("stays clear when nothing qualifies", () => {
    const t = make();
    expect(run(t, 2, () => -30, { peakToHarmonicDb: 3 }).at(-1)?.status).toBe("clear");
  });

  it("watches a steady pure tone but never raises ringing", () => {
    const reports = run(make(), 10, () => -30);
    expect(reports.at(-1)?.status).toBe("watching");
    expect(reports.some((r) => r.status === "ringing")).toBe(false);
  });

  it("does not watch a tone until it has persisted", () => {
    const reports = run(make(), 0.5, () => -30);
    expect(reports[3]?.status).toBe("clear");
    expect(reports.at(-1)?.status).toBe("watching");
  });

  it("raises ringing for a tone growing 15 dB per second, quickly", () => {
    const reports = run(make(), 2, (t) => -50 + 15 * t);
    const first = reports.find((r) => r.status === "ringing");
    expect(first).toBeDefined();
    expect(first?.timeSeconds).toBeLessThan(0.7);
    expect(first?.tones[0]?.growthDbPerSecond).toBeGreaterThan(10);
  });

  it("warns of a tone climbing slowly and steadily before it rings, and not of a steady one", () => {
    const climbing = run(make(), 2, (t) => -40 + 4 * t);
    expect(climbing.at(-1)?.tones[0]?.building).toBe(true);
    expect(climbing.some((r) => r.status === "ringing")).toBe(false);
    const steady = run(make(), 2, () => -30);
    expect(steady.some((r) => r.tones[0]?.building)).toBe(false);
  });

  it("does not call slow drift in level ringing", () => {
    expect(run(make(), 10, (t) => -30 + 1 * t).some((r) => r.status === "ringing")).toBe(false);
  });

  it("keeps ringing after the growth stops at the limit of the system", () => {
    const reports = run(make(), 4, (t) => Math.min(-10, -50 + 20 * t));
    expect(reports.at(-1)?.status).toBe("ringing");
  });

  it("stops ringing when the tone falls 10 dB from its peak", () => {
    const t = make();
    run(t, 2, (s) => Math.min(-10, -50 + 20 * s));
    const after = run(t, 1, (s) => -10 - 30 * s);
    expect(after.at(-1)?.status).toBe("watching");
  });

  it("forgets a tone that disappears", () => {
    const t = make();
    run(t, 1, () => -30);
    let report;
    for (let i = 0; i < 20; i++) report = t.update([]);
    expect(report?.status).toBe("clear");
  });

  it("tolerates a single missed frame", () => {
    const t = make();
    run(t, 1, (s) => -50 + 15 * s);
    t.update([]);
    const after = run(t, 0.5, (s) => -35 + 15 * s);
    expect(after.at(-1)?.status).toBe("ringing");
  });

  it("does not track a tone whose frequency wanders", () => {
    const t = make();
    const reports = [];
    for (let i = 0; i < 100; i++) reports.push(t.update([peak(1000 + 12 * i * 0.2 * Math.sin(i * 0.5), -30 + 0.2 * i)]));
    expect(reports.some((r) => r.status === "ringing")).toBe(false);
  });

  it("reports two tones separately, loudest first", () => {
    const t = make();
    let report;
    for (let i = 0; i < 40; i++) report = t.update([peak(1000, -40), peak(3000, -20)]);
    expect(report?.tones.map((x) => Math.round(x.frequency))).toEqual([3000, 1000]);
  });

  it("reset clears everything", () => {
    const t = make();
    run(t, 1, () => -30);
    t.reset();
    expect(t.update([]).status).toBe("clear");
  });

  it("rejects bad options", () => {
    expect(() => createFeedbackTracker({ frameIntervalSeconds: 0, binWidthHz: 5 })).toThrow(RangeError);
  });
});
