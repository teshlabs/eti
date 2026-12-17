import { describe, expect, it } from "vitest";
import { testing } from "@eti/dsp";
import { checkWrong, compareTimelines, momentAt, replayTimeline, type Timeline } from "./lab";

const tl = (advice: Timeline["advice"], rings = 0): Timeline => ({ kind: "eti-replay-timeline", version: "t", audioSeconds: 600, advice, rings: Array.from({ length: rings }, (_, i) => ({ t: i, hz: 2500 })) });

describe("replay lab", () => {
  it("finds a ring in a recording and says when", () => {
    const sampleRate = 24000;
    const bed = testing.pinkNoise({ sampleRate, durationSeconds: 8, rms: 0.02, seed: 3 });
    const ring = testing.feedbackTone({ sampleRate, durationSeconds: 4, frequency: 2500, growthDbPerSecond: 20, startAmplitude: 0.004, ceilingAmplitude: 0.4 });
    for (let i = 0; i < ring.length; i++) bed[3 * sampleRate + i] = (bed[3 * sampleRate + i] ?? 0) + (ring[i] ?? 0);
    const timeline = replayTimeline(bed, sampleRate, { offsetDb: 110 }, "test");
    expect(timeline.audioSeconds).toBe(8);
    expect(timeline.rings.length).toBeGreaterThanOrEqual(1);
    expect(timeline.rings[0]!.t).toBeGreaterThan(3);
    expect(timeline.rings[0]!.t).toBeLessThan(6);
    expect(Math.abs((timeline.rings[0]!.hz ?? 0) - 2500)).toBeLessThan(150);
  });

  it("is quiet on steady pink noise with no ring", () => {
    const sampleRate = 24000;
    const bed = testing.pinkNoise({ sampleRate, durationSeconds: 8, rms: 0.02, seed: 4 });
    expect(replayTimeline(bed, sampleRate, { offsetDb: 110 }).rings).toEqual([]);
  });

  it("matches suggestions by problem within the window, each once", () => {
    const older = tl([{ t: 10, problemId: "boomy", instruction: "a" }, { t: 100, problemId: "harsh", instruction: "b" }, { t: 300, problemId: "boomy", instruction: "a" }], 2);
    const newer = tl([{ t: 25, problemId: "boomy", instruction: "a" }, { t: 500, problemId: "thin", instruction: "c" }], 1);
    const c = compareTimelines(older, newer);
    expect(c.same).toEqual([{ problemId: "boomy", tOld: 10, tNew: 25 }]);
    expect(c.gone.map((g) => g.t)).toEqual([100, 300]);
    expect(c.added.map((g) => g.problemId)).toEqual(["thin"]);
    expect([c.ringsOld, c.ringsNew]).toEqual([2, 1]);
  });

  it("says whether a suggestion marked wrong is still given", () => {
    const marks = [{ serviceSeconds: 100, problemId: "harsh", reason: "not-heard" }, { serviceSeconds: 900, problemId: "boomy", reason: "cannot" }];
    const result = checkWrong(tl([{ t: 130, problemId: "harsh", instruction: "b" }]), marks);
    expect(result.map((r) => r.stillSaid)).toEqual([true, false]);
  });

  it("reads the moment from labelled spans", () => {
    const spans = [{ from: 0, to: 60, moment: "worship" as const }, { from: 60, to: 120, moment: "speaking" as const }];
    expect(momentAt(spans, 30)).toBe("worship");
    expect(momentAt(spans, 60)).toBe("speaking");
    expect(momentAt(spans, 200)).toBeNull();
    expect(momentAt(undefined, 5)).toBeNull();
  });
});
