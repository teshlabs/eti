/**
 * The balance, frame by frame. Each new frame of band levels is explained as the taught shapes of each
 * input plus the room's own noise shapes, and the weights each input's shapes get are kept for the last
 * few seconds. An input's level is the sum of its weights over that time, which is how sound adds.
 *
 * Why frame by frame, on lightly smoothed frames: a voice changes vowel and a keyboard changes chord
 * from one tenth of a second to the next, and a kick is there for a fraction of a second. Fitted on
 * the average of five seconds, the shapes must explain a blur no instrument ever made, and the fit hands
 * energy to whichever shape happens to cover the blur. Fitted where each sound happens, the shapes
 * explain what is actually there. Measured on real recordings in tools/replay balance-eval.
 *
 * Why it is cheap: one fit per frame, warm started from the last, a few dozen multiplicative updates
 * over a few hundred numbers. Twenty frames a second costs well under a millisecond.
 */

const TINY = 1e-20;

export interface FrameBalanceOptions {
  /** The taught shapes of each input, each summing to one. */
  inputs: ReadonlyArray<ReadonlyArray<readonly number[]>>;
  /** Shapes of the room with nothing playing (its hiss, its air handling). */
  background: ReadonlyArray<readonly number[]>;
  /** Frames the estimate adds up: the window length times the frame rate. */
  windowFrames: number;
  /** Multiplicative updates per frame. */
  iterations?: number;
  /**
   * The divergence the fit minimises: 1 is Kullback-Leibler, under 1 lets quiet bands count for more.
   * Chosen from the measurement; see FRAME_BALANCE_BETA.
   */
  beta?: number;
}

export interface FrameBalanceEstimate {
  /** Each input's level in dB on the scale of the band levels, from its power summed over the window. */
  levelDb: number[];
  /** Each input's level against the reference input, in dB. */
  relativeDb: number[];
  /** Share of the window's energy the shapes left unexplained, 0 for all of it explained. */
  residual: number;
  /** Frames in the window so far. */
  frames: number;
}

export interface FrameBalance {
  /** Fit one frame of band levels (dB). Frames with no energy are skipped. */
  push(levelsDb: ArrayLike<number>): void;
  /** The balance over the window, or null with no frame in it yet. */
  estimate(reference: number): FrameBalanceEstimate | null;
  reset(): void;
}

export const FRAME_BALANCE_ITERATIONS = 30;
export const FRAME_BALANCE_BETA = 1;

export function createFrameBalance(options: FrameBalanceOptions): FrameBalance {
  const beta = options.beta ?? FRAME_BALANCE_BETA;
  const iterations = options.iterations ?? FRAME_BALANCE_ITERATIONS;
  const shapes: Array<readonly number[]> = [];
  const owner: number[] = [];
  options.inputs.forEach((list, i) => {
    for (const s of list) {
      shapes.push(s);
      owner.push(i);
    }
  });
  for (const s of options.background) {
    shapes.push(s);
    owner.push(-1);
  }
  const n = shapes.length;
  const inputs = options.inputs.length;
  const bands = shapes[0]?.length ?? 0;
  const w = new Float64Array(n * bands);
  shapes.forEach((s, j) => {
    for (let b = 0; b < bands; b++) w[j * bands + b] = s[b] ?? 0;
  });
  const window = Math.max(1, Math.round(options.windowFrames));
  // One row per frame in the window: each input's power, then the frame's power and what was left unexplained.
  const ring = new Float64Array(window * (inputs + 2));
  let count = 0;
  let head = 0;
  let h: Float64Array | null = null;
  const v = new Float64Array(bands);
  const model = new Float64Array(bands);
  const num = new Float64Array(n);
  const den = new Float64Array(n);

  const rebuild = (cur: Float64Array): void => {
    model.fill(TINY);
    for (let j = 0; j < n; j++) {
      const hj = cur[j] as number;
      if (hj === 0) continue;
      const base = j * bands;
      for (let b = 0; b < bands; b++) model[b] = (model[b] as number) + hj * (w[base + b] as number);
    }
  };

  return {
    push(levelsDb) {
      if (n === 0 || levelsDb.length !== bands) return;
      let total = 0;
      for (let b = 0; b < bands; b++) {
        const db = levelsDb[b] as number;
        const p = Number.isFinite(db) ? Math.pow(10, db / 10) : 0;
        v[b] = p;
        total += p;
      }
      if (!(total > 0)) return;
      // Warm start from the last frame, but never from zero: a weight at zero could never grow back.
      const cur = new Float64Array(n);
      for (let j = 0; j < n; j++) cur[j] = h ? Math.max(h[j] as number, total * 1e-6) : total / n;
      for (let it = 0; it < iterations; it++) {
        rebuild(cur);
        num.fill(0);
        den.fill(0);
        for (let b = 0; b < bands; b++) {
          const m = model[b] as number;
          // For beta 1 these are v/m and 1, the KL update; written out so that case costs no powers.
          const up = beta === 1 ? (v[b] as number) / m : (v[b] as number) * Math.pow(m, beta - 2);
          const down = beta === 1 ? 1 : Math.pow(m, beta - 1);
          for (let j = 0; j < n; j++) {
            const wj = w[j * bands + b] as number;
            num[j] = (num[j] as number) + wj * up;
            den[j] = (den[j] as number) + wj * down;
          }
        }
        for (let j = 0; j < n; j++) cur[j] = (cur[j] as number) * ((den[j] as number) > 0 ? (num[j] as number) / (den[j] as number) : 1);
      }
      h = cur;
      rebuild(cur);
      let miss = 0;
      for (let b = 0; b < bands; b++) miss += Math.abs((v[b] as number) - (model[b] as number));
      const row = head * (inputs + 2);
      for (let i = 0; i < inputs + 2; i++) ring[row + i] = 0;
      for (let j = 0; j < n; j++) {
        const o = owner[j] as number;
        if (o >= 0) ring[row + o] = (ring[row + o] as number) + (cur[j] as number);
      }
      ring[row + inputs] = total;
      ring[row + inputs + 1] = miss;
      head = (head + 1) % window;
      count = Math.min(window, count + 1);
    },

    estimate(reference) {
      if (count === 0) return null;
      const power = new Array<number>(inputs).fill(0);
      let total = 0;
      let miss = 0;
      for (let r = 0; r < count; r++) {
        const row = r * (inputs + 2);
        for (let i = 0; i < inputs; i++) power[i] = (power[i] as number) + (ring[row + i] as number);
        total += ring[row + inputs] as number;
        miss += ring[row + inputs + 1] as number;
      }
      const levelDb = power.map((p) => (p > 0 ? 10 * Math.log10(p / count) : Number.NEGATIVE_INFINITY));
      const ref = levelDb[reference] ?? Number.NEGATIVE_INFINITY;
      const relativeDb = levelDb.map((l) => (Number.isFinite(l) && Number.isFinite(ref) ? l - ref : Number.NEGATIVE_INFINITY));
      return { levelDb, relativeDb, residual: total > 0 ? Math.min(1, miss / total) : 1, frames: count };
    },

    reset() {
      count = 0;
      head = 0;
      h = null;
    },
  };
}
