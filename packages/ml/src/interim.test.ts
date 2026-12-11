import { describe, expect, it } from "vitest";
import { classIndex } from "./classes";
import { MOMENTS, readInstruments, scoreMoments, topMoment } from "./interim";
import type { RhythmFeatures } from "./rhythm";

function scores(map: Record<string, number>): Float32Array {
  const s = new Float32Array(521).fill(0.001);
  for (const [name, v] of Object.entries(map)) s[classIndex(name)] = v;
  return s;
}
const rhythm = (over: Partial<RhythmFeatures> = {}): RhythmFeatures => ({
  energy: -1,
  onsetsPerSecond: 0.5,
  lowOnsetsPerSecond: 0.2,
  tempoBpm: null,
  tempoStrength: 0,
  speechModulation: 0.4,
  variability: 0.3,
  ...over,
});
const top = (s: Float32Array, r: RhythmFeatures) => topMoment(scoreMoments(s, r)).moment;

describe("moments from class scores", () => {
  it("shares add up to one", () => {
    const m = scoreMoments(scores({ Speech: 0.8 }), rhythm());
    expect(MOMENTS.reduce((t, k) => t + m[k], 0)).toBeCloseTo(1, 6);
  });
  it("hears speaking in plain speech", () => {
    expect(top(scores({ Speech: 0.85 }), rhythm())).toBe("speaking");
  });
  it("hears praise in singing over drums at a fast tempo", () => {
    expect(top(scores({ Singing: 0.6, "Drum kit": 0.7, Music: 0.8 }), rhythm({ tempoBpm: 120, lowOnsetsPerSecond: 2.4 }))).toBe("praise");
  });
  it("hears worship in slow singing with keys and no drums", () => {
    expect(top(scores({ Singing: 0.6, Piano: 0.4, Music: 0.8 }), rhythm({ tempoBpm: 70 }))).toBe("worship");
  });
  it("hears a choir when the choir class is strong and the pulse is slow", () => {
    expect(top(scores({ Choir: 0.8, Singing: 0.7, Music: 0.7 }), rhythm())).toBe("choir");
  });
  it("hears a quiet room as quiet", () => {
    expect(top(scores({ Silence: 0.8 }), rhythm({ energy: -5.5 }))).toBe("silence-crowd");
  });
  it("hears keys under speech as prayer", () => {
    expect(top(scores({ Speech: 0.5, Piano: 0.5 }), rhythm())).toBe("prayer");
  });
  it("hears many voices praying aloud together over keys as prayer, not as a noisy room", () => {
    expect(top(scores({ Speech: 0.55, Crowd: 0.5, Piano: 0.5, Music: 0.5 }), rhythm({ energy: -0.5 }))).toBe("prayer");
  });
  it("still hears plain crowd noise as quiet or crowd", () => {
    expect(top(scores({ Crowd: 0.7, Chatter: 0.6 }), rhythm({ energy: -1 }))).toBe("silence-crowd");
  });
  it("hears instrumental music with no lead voice as offering", () => {
    expect(top(scores({ Piano: 0.5, Music: 0.8, Singing: 0.05 }), rhythm())).toBe("offering");
  });
});

describe("instruments from class scores", () => {
  it("marks present and absent", () => {
    const r = readInstruments(scores({ "Drum kit": 0.6, Piano: 0.05 }));
    expect(r.find((i) => i.id === "kit")?.present).toBe(true);
    expect(r.find((i) => i.id === "piano")?.present).toBe(false);
  });
  it("says the talking drum cannot be detected yet instead of guessing", () => {
    const r = readInstruments(scores({ Drum: 0.9, Percussion: 0.9 }));
    expect(r.find((i) => i.id === "talking")).toEqual({ id: "talking", score: 0, present: null });
  });
});
