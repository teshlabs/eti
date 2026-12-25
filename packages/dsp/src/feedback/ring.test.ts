import { describe, expect, it } from "vitest";
import { LINE_FEATURES } from "./lines";
import { createRingJudge, type RingModel } from "./ring";

const SR = 12000;
const FFT = 8192;
const BINS = FFT / 2 + 1;
const HZ = (600 * SR) / FFT;

/** A model that reads a line's climb alone: a climbing line is a loop, a steady one is not. */
const n = LINE_FEATURES.length;
const slope = LINE_FEATURES.indexOf("slope1");
const model: RingModel = {
  mean: new Array<number>(n).fill(0),
  scale: new Array<number>(n).fill(1),
  hidden: { weights: [Array.from({ length: n }, (_, i) => (i === slope ? 10 : 0))], bias: [0] },
  out: { weights: [1], bias: -5 },
  threshold: 0.9,
  veto: 0.1,
  holdLooks: 3,
  overrideSeconds: 6,
};

function heard(levelDb: (t: number) => number, seconds: number) {
  const judge = createRingJudge({ model, sampleRate: SR, fftSize: FFT });
  for (let f = 0; f * 0.1 < seconds; f++) {
    const power = new Float64Array(BINS).fill(1e-6);
    power[600] = 1e-6 * 10 ** (levelDb(f * 0.1) / 10);
    judge.update(power);
  }
  return judge;
}

describe("the ring judge", () => {
  it("takes back a call on a line that reads as a note, and lets it stand once held long enough", () => {
    const judge = heard(() => 20, 8);
    expect(judge.stands(HZ, 1)).toBe(false);
    expect(judge.stands(HZ, 6)).toBe(true);
    expect(judge.own()).toEqual([]);
  });

  it("leaves a call alone where it has no line to judge", () => {
    expect(heard(() => 20, 8).stands(3000, 1)).toBe(true);
  });

  it("calls a climbing line itself and lets a detector's call on it stand", () => {
    const judge = heard((t) => 8 + 3 * t, 9);
    expect(judge.stands(HZ, 0)).toBe(true);
    expect(judge.own().some((c) => Math.abs(c.frequency - HZ) < 3)).toBe(true);
  });
});
