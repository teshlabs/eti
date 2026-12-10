import { describe, expect, it } from "vitest";
import { sti } from "@eti/dsp";
import { clarityAdvice, clarityWord, createClarityTracker, octaveEchoes } from "./clarity";
import type { RoomSummary } from "./room";

const room = (rt: number, byOctave = true): RoomSummary => ({
  rt60Seconds: rt,
  ...(byOctave ? { rt60ByOctave: [125, 250, 500, 1000, 2000, 4000].map((centreHz) => ({ centreHz, rt60Seconds: rt })) } : {}),
  bassBuildUp: null, ringRisks: [], bassBalanceDb: 0, brightnessDb: 0, reliable: true, passesHeard: 3, centres: [], levelsDb: [],
});

/** A talker: phrases at `speech` dB with pauses at `noise` dB, one sample a second. */
function run(rt: number, speech: number, noise: number, band = false) {
  const tracker = createClarityTracker();
  let r = null as ReturnType<typeof tracker.update>;
  for (let t = 0; t < 40; t++) r = tracker.update(t, t % 5 === 4 ? noise : speech, true, room(rt), band);
  return r;
}

describe("clarity", () => {
  it("matches the index worked out by hand for a known room and ratio", () => {
    // 0.6 s echo and 25 dB between speech and the pauses: both limits are mild.
    const r = run(0.6, 70, 45);
    const hand = sti({ rt60Seconds: new Array<number>(7).fill(0.6), snrDb: 25 });
    expect(Math.abs((r?.sti ?? 0) - hand)).toBeLessThan(0.05);
    expect(r?.word).toBe("Clear");
  });

  it("gives words by index", () => {
    expect(clarityWord(0.7)).toBe("Clear");
    expect(clarityWord(0.5)).toBe("Mostly clear");
    expect(clarityWord(0.3)).toBe("Hard to follow");
  });

  it("calls an echoing hall hard to follow and blames the echo", () => {
    const r = run(3.5, 70, 40);
    expect(r?.word).not.toBe("Clear");
    expect(r?.cause).toBe("echo");
  });

  it("blames the band when the noise is the limit and music is playing", () => {
    const r = run(0.4, 70, 66, true);
    expect(r?.word).not.toBe("Clear");
    expect(r?.cause).toBe("band");
  });

  it("says nothing without a room check, outside speaking, or before enough speech is heard", () => {
    const t1 = createClarityTracker();
    let r = null as ReturnType<typeof t1.update>;
    for (let t = 0; t < 40; t++) r = t1.update(t, 70, true, null, false);
    expect(r).toBeNull();
    const t2 = createClarityTracker();
    for (let t = 0; t < 40; t++) r = t2.update(t, 70, false, room(1), false);
    expect(r).toBeNull();
    const t3 = createClarityTracker();
    expect(t3.update(0, 70, true, room(1), false)).toBeNull();
  });

  it("uses the speech-range echo for rooms saved before the octave figures existed", () => {
    expect(octaveEchoes(room(1.4, false))).toEqual(new Array<number>(7).fill(1.4));
    expect(clarityAdvice("none", "Main")).toBeNull();
    expect(clarityAdvice("echo", "House")).toContain("house");
  });
});
