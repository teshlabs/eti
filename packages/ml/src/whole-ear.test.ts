import { describe, expect, it } from "vitest";
import { createSteadyHearing } from "./steady-hearing";
import { WHOLE_EAR_STEADY, createWholeEar, frameFromScores, levelOutputs, parseWholeEarConfig, voiceGapDb } from "./whole-ear";
import type { OrtLike } from "./runner";

const config = parseWholeEarConfig({
  classes: ["voice", "piano", "synthesizer", "banjo", "talking_drum"],
  thresholds: { voice: 0.4, piano: 0.6, synthesizer: null, banjo: 0.5, talking_drum: 0.7 },
});

describe("whole ear", () => {
  it("names only classes that passed their bar, at or over their own threshold", () => {
    const f = frameFromScores([0.41, 0.59, 0.99, 0.99, 0.9], config, 12);
    // Piano is under its bar, the pad never passed, a banjo has no place in Etí's list.
    expect(f.playing.map((d) => d.id).sort()).toEqual(["talking-drum", "voices"]);
    expect(f.unknown).toBe(false);
    expect(f.timeSeconds).toBe(12);
  });

  it("reads a score just at the bar as just named and a sure score as sure", () => {
    const f = frameFromScores([0.4, 1, 0, 0, 0], config, 0);
    const voice = f.playing.find((d) => d.id === "voices");
    const piano = f.playing.find((d) => d.id === "acoustic-piano");
    expect(voice?.confidence).toBeCloseTo(0.5, 6);
    expect(piano?.confidence).toBeCloseTo(1, 6);
  });

  it("treats a reading of the wrong size as unknown, never as silence", () => {
    expect(frameFromScores([0.9, 0.9], config, 3).unknown).toBe(true);
  });

  it("refuses a class file without a class list and drops thresholds outside 0 to 1", () => {
    expect(() => parseWholeEarConfig({ thresholds: {} })).toThrow();
    const c = parseWholeEarConfig({ classes: ["voice", "piano"], thresholds: { voice: 1.2, piano: "0.5" } });
    expect(c.thresholds).toEqual({ voice: null, piano: null });
  });

  it("shows a part on the panel after two of three readings two seconds apart, and holds it through one miss", () => {
    const steady = createSteadyHearing(WHOLE_EAR_STEADY);
    const read = (t: number, voice: number) => steady.update({ ...frameFromScores([voice, 0, 0, 0, 0], config, t), heard: "music" });
    expect(read(0, 0.9).playing).toHaveLength(0);
    expect(read(2, 0.9).playing.map((d) => d.id)).toEqual(["voices"]);
    expect(read(4, 0.1).playing.map((d) => d.id)).toEqual(["voices"]);
    expect(read(6, 0.9).playing.map((d) => d.id)).toEqual(["voices"]);
  });
});

const LEVELS = { parts: ["voice", "keys", "guitar", "bass", "drums", "other"], zones: ["Boom", "Warmth", "Body", "Clarity", "Air"], floorDb: -40, underDb: -6, voiceBuriedBelowDb: -13.5 };
const withLevels = parseWholeEarConfig({ classes: ["voice", "piano"], thresholds: { voice: 0.4, piano: 0.6 }, levels: LEVELS });

/** A reading with each part's level as given and every zone share at the floor. */
function reading(parts: number[]): number[] {
  return [...parts, ...Array.from({ length: 30 }, () => -40)];
}

describe("the level reader in the ear's file", () => {
  it("reads the parts, the zones and the singer's line from the file", () => {
    expect(withLevels.levels).toEqual({ parts: LEVELS.parts, zones: LEVELS.zones, voiceBuriedBelowDb: -13.5 });
    expect(levelOutputs(withLevels.levels!)).toBe(36);
  });

  it("has no level reader in a file without one, or with one that says nothing usable", () => {
    expect(config.levels).toBeNull();
    expect(parseWholeEarConfig({ classes: ["voice"], thresholds: {}, levels: { ...LEVELS, parts: ["keys", "bass"] } }).levels).toBeNull();
    expect(parseWholeEarConfig({ classes: ["voice"], thresholds: {}, levels: { ...LEVELS, voiceBuriedBelowDb: 2 } }).levels).toBeNull();
    expect(parseWholeEarConfig({ classes: ["voice"], thresholds: {}, levels: { ...LEVELS, voiceBuriedBelowDb: "-13" } }).levels).toBeNull();
  });

  it("puts the singer against the loudest other part, not against the sum or the first", () => {
    // The singer is loudest: 0 dB against the loudest part, and the guitar is 4 dB under.
    expect(voiceGapDb(reading([0, -9, -4, -12, -6, -40]), withLevels.levels!)).toBeCloseTo(4, 6);
    // The drums are loudest and the singer 15 dB under them.
    expect(voiceGapDb(reading([-15, -9, -20, -5, 0, -40]), withLevels.levels!)).toBeCloseTo(-15, 6);
  });

  it("gives no gap for a reading of the wrong size", () => {
    expect(voiceGapDb([0, -3, -6], withLevels.levels!)).toBeNull();
  });

  it("returns the level reader's numbers beside the scores, and none when they do not fit the file", async () => {
    const fake = (outputs: Record<string, Float32Array>): OrtLike =>
      ({
        Tensor: class {
          constructor(
            public type: string,
            public data: Float32Array,
            public dims: number[],
          ) {}
        },
        InferenceSession: { create: async () => ({ run: async () => Object.fromEntries(Object.entries(outputs).map(([k, v]) => [k, { data: v }])), release: async () => {} }) },
      }) as unknown as OrtLike;
    const scores = new Float32Array([0.5, 0.1]);
    const levels = new Float32Array(reading([-15, -9, -20, -5, 0, -40]));
    const ear = await createWholeEar(fake({ scores, levels }), new Uint8Array(), withLevels);
    const r = await ear.read(new Float32Array(10));
    expect(r.scores).toBe(scores);
    expect(r.levels).toBe(levels);
    const short = await createWholeEar(fake({ scores, levels: new Float32Array(5) }), new Uint8Array(), withLevels);
    expect((await short.read(new Float32Array(10))).levels).toBeNull();
    const plain = await createWholeEar(fake({ scores, levels }), new Uint8Array(), { ...withLevels, levels: null });
    expect((await plain.read(new Float32Array(10))).levels).toBeNull();
  });
});

