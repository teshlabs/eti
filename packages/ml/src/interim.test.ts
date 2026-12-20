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
  highOnsetsPerSecond: 0.3,
  percussiveOnsetsPerSecond: 0.2,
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
  it("lets how driving the music sounds decide praise against worship, whatever the tempo reads", () => {
    // Worship with the drums still in at 120 on the tempo reading, and a melody that fills the low counts:
    // the old rule called this praise (Daniel, 19 Dec 2026). Mellow moods over seconds say worship.
    const band = scores({ Singing: 0.6, "Drum kit": 0.4, Piano: 0.3, Music: 0.8 });
    const busy = rhythm({ tempoBpm: 120, tempoStrength: 0.4, lowOnsetsPerSecond: 6 });
    expect(topMoment(scoreMoments(band, busy)).moment).toBe("praise");
    expect(topMoment(scoreMoments(band, busy, 0.15)).moment).toBe("worship");
    // A slow-reading pulse with the whole band pushing is still praise.
    expect(topMoment(scoreMoments(band, rhythm({ tempoBpm: 70, tempoStrength: 0.5 }), 0.9)).moment).toBe("praise");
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
  // Daniel's test, 19 Dec 2026: worship songs with the kit playing were heard as praise, and a choir
  // singing alone (no band) was heard as praise too.
  it("hears worship in slow singing even when the drums are playing", () => {
    expect(top(scores({ Singing: 0.6, "Drum kit": 0.6, Piano: 0.3, Music: 0.8 }), rhythm({ tempoBpm: 72, tempoStrength: 0.5, lowOnsetsPerSecond: 1.2 }))).toBe("worship");
  });
  it("hears a choir singing alone as the choir, even through a phone speaker where the choir class is weak", () => {
    expect(top(scores({ Singing: 0.65, Choir: 0.2, Music: 0.5 }), rhythm({ tempoBpm: 100, tempoStrength: 0.4 }))).toBe("choir");
  });
  it("hears a choir singing a quick song alone as the choir", () => {
    expect(top(scores({ Choir: 0.7, Singing: 0.7, Music: 0.6 }), rhythm({ tempoBpm: 125, tempoStrength: 0.6 }))).toBe("choir");
  });
  it("still hears praise when the band drives a quick song under the singers", () => {
    expect(top(scores({ Singing: 0.6, "Drum kit": 0.7, "Bass guitar": 0.4, Music: 0.8 }), rhythm({ tempoBpm: 124, tempoStrength: 0.6, lowOnsetsPerSecond: 2.4 }))).toBe("praise");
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
