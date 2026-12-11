import { describe, expect, it } from "vitest";
import { createSituationBuilder, dominantRole, type SituationInput } from "./situation";
import type { AnalysisFrame } from "./pipeline";

const centres = Array.from({ length: 25 }, (_, i) => Math.round(50 * Math.pow(2, i / 3)));
function flatBands(over: (fc: number) => number = () => 0): number[] {
  return centres.map((fc) => {
    const base = fc < 160 ? 3 : fc < 400 ? 2 : fc < 1000 ? 0 : fc < 5000 ? -2 : -8;
    return -30 + base + over(fc);
  });
}

function frame(t: number, over: Partial<AnalysisFrame> = {}, bandOver?: (fc: number) => number): AnalysisFrame {
  return {
    timeSeconds: t,
    guard: { confidence: 0.9, issues: [], levelDbfs: -30 },
    loudness: { momentaryLufs: -20, shortTermLufs: -20 },
    level: { zSlowDbfs: -30, aSlowDbfs: -30, cSlowDbfs: -28 },
    leqFramesDbfs: [],
    leqA: { oneMinute: -30, tenMinute: -30, sixtyMinute: -30 } as unknown as AnalysisFrame["leqA"],
    bands: { centres, levelsDb: flatBands(bandOver) },
    speechBands: { centres: [], levelsDb: [] },
    lowEnd: { subDb: -40, sustainedDb: -45, peakDb: -35, punchDb: 8, kickCount: 0, coveredSeconds: 3 },
    sibilance: { sibilanceDb: -50, voiceDb: -40, ratioDb: -10 },
    feedback: { timeSeconds: t, status: "clear", tones: [] },
    ...over,
  };
}
const input = (f: AnalysisFrame, over: Partial<SituationInput> = {}): SituationInput => ({
  frame: f,
  moment: "speaking",
  instruments: null,
  speechModulation: null,
  offsetDb: 100,
  doseFraction: 0,
  room: null,
  mixerKind: "digital",
  gearGeq: true,
  ...over,
});

describe("situation builder", () => {
  it("measures level against the range for the moment, and says nothing before calibration", () => {
    const b = createSituationBuilder();
    // -30 dBFS + 100 = 70 dB(A): inside the Speaking range 70 to 82, so 12 under the top.
    const s = b.update(input(frame(1)));
    expect(s.metrics["level.spl_a"]).toBeCloseTo(70, 5);
    expect(s.metrics["level.over_moment_db"]).toBeCloseTo(-12, 5);
    const loud = b.update(input(frame(2, { level: { zSlowDbfs: -10, aSlowDbfs: -10, cSlowDbfs: -9 } })));
    expect(loud.flags["level.too_loud_for_moment"]).toBe(true);
    const uncal = createSituationBuilder().update(input(frame(1), { offsetDb: null }));
    expect(uncal.metrics["level.spl_a"]).toBeNull();
    expect(uncal.flags["level.too_loud_for_moment"]).toBe(false);
  });

  it("reads tone zones against target, and a boosted boom as a positive deviation", () => {
    const b = createSituationBuilder();
    expect(b.update(input(frame(1)))["metrics"]["zone.boom.dev_db"]).toBeCloseTo(0, 0);
    const heavy = b.update(input(frame(2, {}, (fc) => (fc < 160 ? 9 : 0))));
    expect(heavy.metrics["zone.boom.dev_db"]).toBeGreaterThan(7);
    expect(heavy.metrics["zone.warmth.dev_db"] as number).toBeLessThan(2);
  });

  it("measures the swing of speech level over the last 20 seconds", () => {
    const b = createSituationBuilder();
    let s = b.update(input(frame(0)));
    for (let t = 1; t <= 40; t++) s = b.update(input(frame(t, { level: { zSlowDbfs: -30, aSlowDbfs: t % 2 === 0 ? -20 : -40, cSlowDbfs: -30 } })));
    expect(s.metrics["level.swing_db"]).toBeGreaterThan(15);
    const steady = createSituationBuilder();
    for (let t = 0; t <= 40; t++) s = steady.update(input(frame(t)));
    expect(s.metrics["level.swing_db"]).toBeLessThan(1);
  });

  it("counts kick hits over the last 30 seconds, not since the start", () => {
    const b = createSituationBuilder();
    let s = b.update(input(frame(0)));
    for (let t = 1; t <= 100; t++) s = b.update(input(frame(t, { lowEnd: { subDb: -40, sustainedDb: -45, peakDb: -35, punchDb: 8, kickCount: t < 60 ? t : 60, coveredSeconds: 3 } })));
    expect(s.metrics["lowend.kick_count"]).toBe(0);
    for (let t = 101; t <= 110; t++) s = b.update(input(frame(t, { lowEnd: { subDb: -40, sustainedDb: -45, peakDb: -35, punchDb: 8, kickCount: 60 + (t - 100), coveredSeconds: 3 } })));
    expect(s.metrics["lowend.kick_count"]).toBe(10);
  });

  it("flags ringing and building, and carries the pitch", () => {
    const b = createSituationBuilder();
    const ring = b.update(input(frame(1, { feedback: { timeSeconds: 1, status: "ringing", tones: [{ frequency: 2500, levelDb: -20, growthDbPerSecond: 12, ageSeconds: 1, state: "ringing" }] } })));
    expect(ring.flags["feedback.ringing"]).toBe(true);
    expect(ring.metrics["feedback.freq_hz"]).toBe(2500);
    const watch = b.update(input(frame(2, { feedback: { timeSeconds: 2, status: "watching", tones: [{ frequency: 800, levelDb: -30, growthDbPerSecond: 3, ageSeconds: 1, state: "watching" }] } })));
    expect(watch.flags["feedback.building"]).toBe(true);
    expect(watch.flags["feedback.ringing"]).toBe(false);
    const held = b.update(input(frame(3, { feedback: { timeSeconds: 3, status: "watching", tones: [{ frequency: 440, levelDb: -30, growthDbPerSecond: 0, ageSeconds: 5, state: "watching" }] } })));
    expect(held.flags["feedback.building"]).toBe(false);
  });

  it("never invents a number it cannot measure", () => {
    const s = createSituationBuilder().update(input(frame(1)));
    for (const m of ["level.pumping_db", "lowend.rumble_db", "noise.floor_db", "balance.dominance_db"]) expect(s.metrics[m], m).toBeNull();
  });

  it("takes the mixer and gear from what the church told Etí", () => {
    const s = createSituationBuilder().update(input(frame(1), { mixerKind: "analog", gearGeq: false }));
    expect(s.flags["mixer.analog"]).toBe(true);
    expect(s.flags["mixer.digital"]).toBe(false);
    expect(s.flags["gear.geq"]).toBe(false);
  });

  it("names the most prominent playing instrument, or none", () => {
    expect(dominantRole(null)).toBeNull();
    expect(
      dominantRole([
        { id: "keys", score: 0.4, present: true },
        { id: "kit", score: 0.7, present: true },
        { id: "organ", score: 0.9, present: false },
      ]),
    ).toBe("kit");
  });
});

describe("balance metrics", () => {
  const reading = { reference: "main-voice" as const, relativeDb: {}, offDb: { keys: 5, guitar: -4 }, dominant: { group: "keys" as const, overDb: 5 }, confidence: 0.9, trusted: true };

  it("passes the distance outside the range for each part when the estimate is trusted", () => {
    const s = createSituationBuilder().update(input(frame(1), { balance: reading }));
    expect(s.metrics["balance.keys_off_db"]).toBe(5);
    expect(s.metrics["balance.guitar_off_db"]).toBe(-4);
    expect(s.metrics["balance.dominance_db"]).toBe(5);
    expect(s.metrics["balance.confidence"]).toBe(0.9);
  });

  it("is missing when the estimate is not trusted or the band was never taught", () => {
    for (const b of [{ ...reading, trusted: false }, null]) {
      const s = createSituationBuilder().update(input(frame(1), { balance: b }));
      expect(s.metrics["balance.keys_off_db"]).toBeNull();
      expect(s.metrics["balance.dominance_db"]).toBeNull();
    }
  });
});
