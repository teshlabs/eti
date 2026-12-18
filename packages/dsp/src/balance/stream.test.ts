import { describe, expect, it } from "vitest";
import { createRng } from "../testing/random";
import { createFrameBalance } from "./stream";

/**
 * Known answers: frames built as exact mixtures of the taught shapes with weights drawn per frame, so the
 * true power of each input over the window is known to the last digit.
 */

const BANDS = 25;
const unit = (v: number[]): number[] => {
  const s = v.reduce((a, b) => a + b, 0);
  return v.map((x) => x / s);
};
// Shapes that overlap, as instruments do, but are not the same.
function shapesFor(seed: number, k: number): number[][] {
  const rng = createRng(seed);
  return Array.from({ length: k }, () => {
    const centre = rng() * BANDS;
    return unit(Array.from({ length: BANDS }, (_, b) => Math.exp(-(((b - centre) / 4) ** 2)) + 0.02 * rng()));
  });
}
const toDb = (p: number[]): number[] => p.map((x) => 10 * Math.log10(x));

function mixture(inputs: number[][][], weights: number[][]): number[] {
  const out = new Array<number>(BANDS).fill(0);
  inputs.forEach((list, i) => list.forEach((s, j) => s.forEach((x, b) => (out[b] = (out[b] as number) + x * ((weights[i] as number[])[j] as number)))));
  return out;
}

describe("the balance fitted frame by frame", () => {
  const inputs = [shapesFor(1, 2), shapesFor(2, 2), shapesFor(3, 2)];
  const background = shapesFor(9, 1);

  // Shapes that touch but each have their own region, so the right answer is the only answer. Where shapes
  // cover each other heavily no fitter can split them exactly; that case is measured on real recordings
  // in tools/replay balance-eval, not here.
  const bump = (centre: number, width: number): number[] => unit(Array.from({ length: BANDS }, (_, b) => Math.exp(-(((b - centre) / width) ** 2)) + 1e-3));
  const apart = [[bump(3, 2), bump(7, 2)], [bump(11, 2), bump(15, 2)], [bump(19, 2), bump(22, 2)]];
  for (const [beta, bound] of [[1, 0.5], [0.5, 1]] as const) {
    it(`finds each input's power over the window within ${bound} dB of the truth (beta ${beta})`, () => {
      const inputs = apart;
      const fit = createFrameBalance({ inputs, background, windowFrames: 100, iterations: 200, beta });
      const rng = createRng(42);
      const gains = [1, 0.25, 0.05];
      const truth = [0, 0, 0];
      for (let f = 0; f < 100; f++) {
        // Each frame its own blend of each input's two shapes, as a voice moves between vowels.
        const w = gains.map((g) => [g * rng(), g * rng()]);
        w.forEach((pair, i) => (truth[i] = (truth[i] as number) + (pair[0] as number) + (pair[1] as number)));
        fit.push(toDb(mixture([...inputs, background], [...w, [1e-4]])));
      }
      const est = fit.estimate(0);
      expect(est).not.toBeNull();
      const want = toDb(truth).map((d, _i, all) => d - (all[0] as number));
      est!.relativeDb.forEach((d, i) => expect(Math.abs(d - (want[i] as number))).toBeLessThan(bound));
      expect(est!.residual).toBeLessThan(0.02);
    });
  }

  it("counts only the last window: a fader move shows once the window has passed it", () => {
    const fit = createFrameBalance({ inputs, background, windowFrames: 20, iterations: 100 });
    for (let f = 0; f < 40; f++) fit.push(toDb(mixture([...inputs, background], [[1, 1], [0.1, 0.1], [0.1, 0.1], [1e-4]])));
    const before = fit.estimate(0)!.relativeDb[1] as number;
    expect(before).toBeLessThan(-8);
    for (let f = 0; f < 20; f++) fit.push(toDb(mixture([...inputs, background], [[1, 1], [1, 1], [0.1, 0.1], [1e-4]])));
    // The move is 20 dB; what is left is the same overlap error as above, not the old frames.
    expect(fit.estimate(0)!.relativeDb[1]).toBeGreaterThan(-1.5);
    expect(fit.estimate(0)!.frames).toBe(20);
  });

  it("gives nothing before a frame, skips silent frames and starts again after a reset", () => {
    const fit = createFrameBalance({ inputs, background, windowFrames: 10 });
    expect(fit.estimate(0)).toBeNull();
    fit.push(new Array<number>(BANDS).fill(Number.NEGATIVE_INFINITY));
    expect(fit.estimate(0)).toBeNull();
    fit.push(toDb(mixture([...inputs, background], [[1, 1], [1, 1], [1, 1], [1]])));
    expect(fit.estimate(0)!.frames).toBe(1);
    fit.reset();
    expect(fit.estimate(0)).toBeNull();
  });

  it("fits a second of frames for eight inputs well inside the 5 ms budget", () => {
    const many = Array.from({ length: 8 }, (_, i) => shapesFor(20 + i, 4));
    const fit = createFrameBalance({ inputs: many, background: shapesFor(40, 2), windowFrames: 100 });
    const frames = Array.from({ length: 20 }, (_, f) => toDb(mixture(many, many.map((_, i) => [1, 0.5, 0.2, 0.1].map((x) => x * (1 + ((f + i) % 3)))))));
    // Warm the code up first so the timing is the steady cost, not the compiler's first pass.
    for (let r = 0; r < 20; r++) for (const f of frames) fit.push(f);
    const t0 = performance.now();
    for (let r = 0; r < 20; r++) for (const f of frames) fit.push(f);
    expect((performance.now() - t0) / 20).toBeLessThan(5);
  });
});
