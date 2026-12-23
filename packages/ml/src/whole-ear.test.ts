import { describe, expect, it } from "vitest";
import { createSteadyHearing } from "./steady-hearing";
import { WHOLE_EAR_STEADY, frameFromScores, parseWholeEarConfig } from "./whole-ear";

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
