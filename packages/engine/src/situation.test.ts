import { describe, expect, it } from "vitest";
import { createSituationBuilder, dominantRole, type SituationInput } from "./situation";
import { PHONE_BASS_LOSS_DB } from "./tone";
import type { AnalysisFrame } from "./pipeline";

const centres = Array.from({ length: 25 }, (_, i) => Math.round(50 * Math.pow(2, i / 3)));
function flatBands(over: (fc: number) => number = () => 0): number[] {
  return centres.map((fc) => {
    // On the music target as the seat hears it; the phone's small microphone hears the deep bass weaker.
    const base = fc < 160 ? 3 - PHONE_BASS_LOSS_DB : fc < 400 ? 2 : fc < 1000 ? 0 : fc < 5000 ? -2 : -8;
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
  programPresent: true,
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
    // The bands are shaped like the music target, so the test reads them in a music moment.
    const b = createSituationBuilder();
    expect(b.update(input(frame(1), { moment: "worship" }))["metrics"]["zone.boom.dev_db"]).toBeCloseTo(0, 0);
    const heavy = b.update(input(frame(2, {}, (fc) => (fc < 160 ? 9 : 0)), { moment: "worship" }));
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
    const watch = b.update(input(frame(2, { feedback: { timeSeconds: 2, status: "watching", tones: [{ frequency: 800, levelDb: -30, growthDbPerSecond: 3, ageSeconds: 1, state: "watching", building: true }] } })));
    expect(watch.flags["feedback.building"]).toBe(true);
    expect(watch.flags["feedback.ringing"]).toBe(false);
    const held = b.update(input(frame(3, { feedback: { timeSeconds: 3, status: "watching", tones: [{ frequency: 440, levelDb: -30, growthDbPerSecond: 0, ageSeconds: 5, state: "watching" }] } })));
    expect(held.flags["feedback.building"]).toBe(false);
    // A tone that only wobbles upwards, without the tracker's steady climb, is not a warning.
    const wobble = b.update(input(frame(4, { feedback: { timeSeconds: 4, status: "watching", tones: [{ frequency: 800, levelDb: -30, growthDbPerSecond: 4, ageSeconds: 2, state: "watching", building: false }] } })));
    expect(wobble.flags["feedback.building"]).toBe(false);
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

describe("while nothing is playing", () => {
  const closed = (f: AnalysisFrame, over: Partial<SituationInput> = {}): SituationInput => input(f, { programPresent: false, ...over });

  it("gives no verdict on level, tone, low end, balance or clarity, and keeps the raw levels", () => {
    const loud = frame(1, { level: { zSlowDbfs: -20, aSlowDbfs: -20, cSlowDbfs: -18 } }, (fc) => (fc < 160 ? 14 : 0));
    const open = createSituationBuilder().update(input(loud));
    expect(open.metrics["zone.boom.dev_db"]).not.toBeNull();
    const s = createSituationBuilder().update(closed(loud));
    for (const key of ["zone.boom.dev_db", "zone.body.dev_db", "zone.clarity.dev_db", "tone.nasal_db", "level.over_moment_db", "level.under_moment_db", "level.swing_db", "lowend.kick_count", "lowend.thump_count", "lowend.kick_punch_db", "sibilance.ratio_db", "balance.dominance_db", "noise.hum_db", "speech.clarity_gap_db"]) {
      expect(s.metrics[key], key).toBeNull();
    }
    expect(s.flags["level.too_loud_for_moment"]).toBe(false);
    expect(s.programPresent).toBe(false);
    // What the mic hears is still there.
    expect(s.metrics["level.dbfs"]).toBe(-20);
    expect(s.metrics["level.spl_a"]).toBe(80);
  });

  it("keeps everything about feedback", () => {
    const ring = frame(1, { feedback: { timeSeconds: 1, status: "ringing", tones: [{ frequency: 2500, growthDbPerSecond: 12 }] as unknown as AnalysisFrame["feedback"]["tones"] } });
    const s = createSituationBuilder().update(closed(ring));
    expect(s.flags["feedback.ringing"]).toBe(true);
    expect(s.metrics["feedback.risk"]).toBe(1);
    expect(s.metrics["feedback.freq_hz"]).toBe(2500);
  });
});

describe("low thumps", () => {
  const speech = [{ id: "speech" as const, score: 0.8, present: true }];
  const nobody = [{ id: "speech" as const, score: 0, present: false }, { id: "kit" as const, score: 0, present: false }];
  const kicks = (t: number, n: number): AnalysisFrame => frame(t, { lowEnd: { subDb: -40, sustainedDb: -45, peakDb: -35, punchDb: 8, kickCount: n, coveredSeconds: 3 } });

  it("count only while a voice is heard", () => {
    const withVoice = createSituationBuilder();
    let s = withVoice.update(input(kicks(1, 0), { instruments: speech }));
    for (let i = 1; i <= 5; i++) s = withVoice.update(input(kicks(1 + i, i), { instruments: speech }));
    expect(s.metrics["lowend.thump_count"]).toBe(5);
    const withoutVoice = createSituationBuilder();
    s = withoutVoice.update(input(kicks(1, 0), { instruments: nobody }));
    for (let i = 1; i <= 5; i++) s = withoutVoice.update(input(kicks(1 + i, i), { instruments: nobody }));
    expect(s.metrics["lowend.thump_count"]).toBe(0);
  });

  it("with no voice, no kit and nothing playing are the phone being handled, for a few seconds after the last one", () => {
    const b = createSituationBuilder();
    const quiet = { instruments: nobody, programPresent: false };
    b.update(input(kicks(1, 0), quiet));
    expect(b.update(input(kicks(2, 1), quiet)).flags["guard.handling_thumps"]).toBe(true);
    expect(b.update(input(kicks(4, 1), quiet)).flags["guard.handling_thumps"]).toBe(true);
    expect(b.update(input(kicks(6, 1), quiet)).flags["guard.handling_thumps"]).toBe(false);
  });

  // Daniel, 19 Dec 2026: music from a phone speaker kept listening quality at 20%, because every bass note
  // the recogniser could not place as a kit was called a hand on the phone.
  it("are not handling while music is playing, even when the recogniser names no kit", () => {
    const b = createSituationBuilder();
    b.update(input(kicks(1, 0), { instruments: nobody, programPresent: true }));
    expect(b.update(input(kicks(2, 3), { instruments: nobody, programPresent: true })).flags["guard.handling_thumps"]).toBe(false);
  });

  it("are not handling when a kit is heard, or when no recogniser is running to say", () => {
    const kit = [{ id: "kit" as const, score: 0.9, present: true }];
    const b = createSituationBuilder();
    b.update(input(kicks(1, 0), { instruments: kit }));
    expect(b.update(input(kicks(2, 3), { instruments: kit })).flags["guard.handling_thumps"]).toBe(false);
    const c = createSituationBuilder();
    c.update(input(kicks(1, 0), { instruments: null }));
    expect(c.update(input(kicks(2, 3), { instruments: null })).flags["guard.handling_thumps"]).toBe(false);
  });
});

describe("the singer against the band, from the level reader", () => {
  const voices = [{ id: "voices", score: 0.9, present: true }];
  const read = (gapDb: number, at: number) => ({ gapDb, buriedBelowDb: -13.5, timeSeconds: at });

  it("reads how far past the buried line the singer sits, positive when buried", () => {
    const b = createSituationBuilder();
    expect(b.update(input(frame(10), { moment: "worship", instruments: voices, voiceLevel: read(-16, 9) })).metrics["band.voice_buried_db"]).toBeCloseTo(2.5, 6);
    expect(b.update(input(frame(11), { moment: "worship", instruments: voices, voiceLevel: read(-3, 11) })).metrics["band.voice_buried_db"]).toBeCloseTo(-10.5, 6);
  });

  it("says nothing without a voice named, without a reading, or with a reading over six seconds old", () => {
    const b = createSituationBuilder();
    const quietVoice = [{ id: "voices", score: 0.2, present: false }];
    expect(b.update(input(frame(10), { moment: "worship", instruments: quietVoice, voiceLevel: read(-20, 10) })).metrics["band.voice_buried_db"]).toBeNull();
    expect(b.update(input(frame(10), { moment: "worship", instruments: null, voiceLevel: read(-20, 10) })).metrics["band.voice_buried_db"]).toBeNull();
    expect(b.update(input(frame(11), { moment: "worship", instruments: voices })).metrics["band.voice_buried_db"]).toBeNull();
    expect(b.update(input(frame(20), { moment: "worship", instruments: voices, voiceLevel: read(-20, 13) })).metrics["band.voice_buried_db"]).toBeNull();
    expect(b.update(input(frame(19), { moment: "worship", instruments: voices, voiceLevel: read(-20, 13) })).metrics["band.voice_buried_db"]).toBeCloseTo(6.5, 6);
  });

  it("counts a lead vocal named on its own as a voice", () => {
    const b = createSituationBuilder();
    const lead = [{ id: "lead-vocal", score: 0.9, present: true }];
    expect(b.update(input(frame(10), { moment: "worship", instruments: lead, voiceLevel: read(-14, 10) })).metrics["band.voice_buried_db"]).toBeCloseTo(0.5, 6);
  });

  it("clears with everything else about the music when nothing is playing", () => {
    const b = createSituationBuilder();
    expect(b.update(input(frame(10), { moment: "worship", instruments: voices, voiceLevel: read(-20, 10), programPresent: false })).metrics["band.voice_buried_db"]).toBeNull();
  });
});

