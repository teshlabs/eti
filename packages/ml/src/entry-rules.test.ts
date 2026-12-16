import { describe, expect, it } from "vitest";
import { classIndex } from "./classes";
import { readEntries } from "./entry-rules";
import { validateFrame } from "./instruments";

const scores = (map: Record<string, number>): Float32Array => {
  const s = new Float32Array(521).fill(0.001);
  for (const [k, v] of Object.entries(map)) s[classIndex(k)] = v;
  return s;
};
const ids = (map: Record<string, number>) => readEntries(scores(map), 1).playing.map((d) => d.id);

describe("rules from class scores to the church instruments", () => {
  it("always gives a frame that satisfies the contract", () => {
    for (const m of [{}, { Trumpet: 0.5, Saxophone: 0.5 }, { "Drum kit": 0.9, Singing: 0.7, Organ: 0.4 }, { Flute: 0.2 }]) expect(validateFrame(readEntries(scores(m), 1))).toEqual([]);
  });
  it("names a trumpet when only the trumpet class is strong", () => {
    expect(ids({ Trumpet: 0.7, "Brass instrument": 0.6 })).toEqual(["trumpet"]);
  });
  it("names a saxophone as a saxophone, not as brass", () => {
    expect(ids({ Saxophone: 0.7 })).toEqual(["saxophone"]);
  });
  it("falls back to the horns family when trumpet and saxophone are too close to tell apart", () => {
    const f = readEntries(scores({ Trumpet: 0.45, Saxophone: 0.42 }), 1);
    expect(f.playing.map((d) => d.id)).toEqual(["horns"]);
    expect(f.playing[0]?.depth).toBe("family");
  });
  it("hears classes the old rules ignored: flute, clarinet, cello, double bass, drum machine, cowbell, gong, harmonica, accordion, clapping", () => {
    for (const [cls, want] of [["Flute", "flute"], ["Clarinet", "clarinet"], ["Cello", "cello"], ["Double bass", "double-bass"], ["Drum machine", "electronic-kit"], ["Cowbell", "agogo-cowbell"], ["Gong", "gong"], ["Harmonica", "harmonica"], ["Accordion", "accordion"], ["Clapping", "clapping"]] as const) {
      expect(ids({ [cls]: 0.6 }), cls).toContain(want);
    }
  });
  it("reports the family when the model hears the family but not the instrument", () => {
    const f = readEntries(scores({ Percussion: 0.5 }), 1);
    expect(f.playing.map((d) => [d.id, d.depth])).toEqual([["percussion", "family"]]);
  });
  it("reports several families at once", () => {
    const got = ids({ Singing: 0.6, "Drum kit": 0.7, "Bass guitar": 0.5, Piano: 0.5 });
    for (const want of ["lead-vocal", "kit", "electric-bass", "acoustic-piano"]) expect(got).toContain(want);
  });
  it("says not sure for a faint score and never claims it", () => {
    const f = readEntries(scores({ Trumpet: 0.15 }), 1);
    expect(f.playing).toEqual([]);
    expect(f.unsure).toEqual(["horns"]);
  });
  it("claims less than the old single bar at 0.2 for confusable instruments", () => {
    expect(ids({ Trumpet: 0.25 })).toEqual([]);
  });
  it("never reports a talking drum or a drum-kit part from class scores", () => {
    const got = ids({ Drum: 0.9, "Hi-hat": 0.9, "Snare drum": 0.9, Percussion: 0.9 });
    expect(got).not.toContain("talking-drum");
    expect(got).not.toContain("hi-hat");
    expect(got).not.toContain("snare");
  });
  it("marks every entry as uncalibrated", () => {
    expect(readEntries(scores({ Singing: 0.9 }), 1).playing.every((d) => !d.calibrated)).toBe(true);
  });
});
