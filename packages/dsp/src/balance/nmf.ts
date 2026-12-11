/**
 * Supervised non-negative factorisation of the room's spectrum, for hearing the balance of a mix from
 * one phone. Each input has a fixed template (its spectrum as heard through this PA in this room); the
 * live spectrum is explained as a sum of those templates with non-negative weights. The weight of a
 * template is that input's power in the room, so the ratio of two weights is how much louder one is
 * than the other.
 *
 * The spectrum is the one-third-octave band power, the same bands the rest of the meters use. Templates
 * are rank one (one shape per input) on purpose: a few seconds of one input playing alone is enough to
 * learn a shape, and a fixed shape cannot wander off to explain something else.
 */

const EPS = 1e-12;

/** Power in each band, from levels in dB. Anything not finite counts as no power. */
export function bandPower(levelsDb: readonly number[]): number[] {
  return levelsDb.map((db) => (Number.isFinite(db) ? Math.pow(10, db / 10) : 0));
}

export function powerToLevelDb(power: number): number {
  return power > 0 ? 10 * Math.log10(power) : Number.NEGATIVE_INFINITY;
}

const sum = (v: readonly number[]): number => v.reduce((s, x) => s + x, 0);

/** A shape that sums to one, so a weight is a power and not a shape and a power mixed together. */
export function normalise(shape: readonly number[]): number[] {
  const total = sum(shape);
  if (!(total > 0)) throw new RangeError("A template needs some energy in it");
  return shape.map((x) => x / total);
}

export interface TemplateOptions {
  /** Band power of the room with nothing playing. Taken away so the template is the instrument, not the hiss. */
  noisePower?: readonly number[];
}

/**
 * The template for one input from frames recorded while it played alone. Frames are band levels in dB.
 * The mean is taken in power, which is how sound adds, and the noise floor is subtracted band by band.
 */
export function learnTemplate(frames: ReadonlyArray<readonly number[]>, options: TemplateOptions = {}): number[] {
  if (frames.length === 0) throw new RangeError("Learning a template needs at least one frame");
  const bands = (frames[0] as readonly number[]).length;
  const mean = new Array<number>(bands).fill(0);
  for (const f of frames) {
    const p = bandPower(f);
    for (let k = 0; k < bands; k++) mean[k] = (mean[k] as number) + (p[k] as number) / frames.length;
  }
  const floor = options.noisePower;
  const clean = mean.map((p, k) => Math.max(0, p - (floor?.[k] ?? 0)));
  return normalise(clean);
}

export interface SolveOptions {
  /** Band power of the room with nothing playing. Taken off the spectrum first, so hiss is never mistaken for an instrument. */
  noisePower?: readonly number[];
  /** Multiplicative update rounds. Twenty is plenty from a warm start. */
  iterations?: number;
  /** Starting weights, normally last second's answer. */
  warmStart?: readonly number[] | undefined;
}

export interface SolveResult {
  /** Power of each template in the room, in the order the templates were given. */
  weights: number[];
  /** How much of the room's energy the templates could not explain, 0 for all of it explained. */
  residual: number;
}

/**
 * Weights for fixed templates by multiplicative updates on the Kullback-Leibler divergence. With each
 * template summing to one the update is just `h = h * (W' (v / Wh))`, which keeps every weight positive
 * and needs no step size. Pure arithmetic over a few dozen numbers, so a second of audio costs far less
 * than a millisecond.
 */
export function solveWeights(power: readonly number[], templates: ReadonlyArray<readonly number[]>, options: SolveOptions = {}): SolveResult {
  const n = templates.length;
  const bands = power.length;
  const total = sum(power);
  if (n === 0 || !(total > 0)) return { weights: new Array<number>(n).fill(0), residual: 1 };
  const iterations = options.iterations ?? 25;
  // Start every template at an equal share unless the last answer is known; a zero would never grow back.
  const warm = options.warmStart;
  const h = new Array<number>(n);
  for (let i = 0; i < n; i++) h[i] = warm ? Math.max(warm[i] ?? 0, total * 1e-6) : total / n;
  const model = new Array<number>(bands);
  for (let it = 0; it < iterations; it++) {
    for (let k = 0; k < bands; k++) {
      let m = 0;
      for (let i = 0; i < n; i++) m += (h[i] as number) * ((templates[i] as readonly number[])[k] as number);
      model[k] = m;
    }
    for (let i = 0; i < n; i++) {
      const t = templates[i] as readonly number[];
      let g = 0;
      for (let k = 0; k < bands; k++) g += (t[k] as number) * ((power[k] as number) / ((model[k] as number) + EPS));
      h[i] = (h[i] as number) * g;
    }
  }
  let err = 0;
  for (let k = 0; k < bands; k++) {
    let m = 0;
    for (let i = 0; i < n; i++) m += (h[i] as number) * ((templates[i] as readonly number[])[k] as number);
    err += Math.abs((power[k] as number) - m);
  }
  return { weights: h, residual: Math.min(1, err / total) };
}

export interface BalanceEstimate {
  /** Level of each input in dB relative to the reference input. The reference itself is 0. */
  relativeDb: number[];
  /** Level of each input in dB on the same scale as the band levels it was heard in. */
  levelDb: number[];
  /** 0 to 1: how well the templates explain the room. Low means the mix holds something Etí was not taught. */
  confidence: number;
  weights: number[];
}

/**
 * The balance in dB. `reference` is the index of the template the others are measured against, the
 * main voice in practice. A template with no weight reads as very quiet, not as an error.
 */
export function estimateBalance(levelsDb: readonly number[], templates: ReadonlyArray<readonly number[]>, reference: number, options: SolveOptions = {}): BalanceEstimate {
  const floor = options.noisePower;
  // The floor is measured, not fitted: letting it float as one more template lets it soak up energy that belongs to the band.
  const power = bandPower(levelsDb).map((p, k) => Math.max(0, p - (floor?.[k] ?? 0)));
  const solved = solveWeights(power, templates, options);
  const levelDb = solved.weights.map(powerToLevelDb);
  const ref = levelDb[reference] ?? Number.NEGATIVE_INFINITY;
  const relativeDb = levelDb.map((l) => (Number.isFinite(l) && Number.isFinite(ref) ? l - ref : Number.NEGATIVE_INFINITY));
  // A mix that the templates reproduce within a fifth is trusted fully; one they miss by half is not trusted at all.
  const confidence = Math.max(0, Math.min(1, 1 - (solved.residual - 0.2) / 0.3));
  return { relativeDb, levelDb, confidence, weights: solved.weights };
}

/**
 * Refine a template from one volunteer's move. Before and after are band power with one input changed
 * by `gainChangeDb` and nothing else touched. The change in power in each band is that input's own power
 * there times (g - 1), where g is the change as a power ratio, so dividing gives its contribution per band.
 * Bands that barely changed are left to the old template. The new template is a blend, so one noisy move
 * cannot throw away what the line check learned.
 */
export function refineTemplate(
  template: readonly number[],
  before: readonly number[],
  after: readonly number[],
  gainChangeDb: number,
  options: { rate?: number; minChangeShare?: number } = {},
): number[] {
  const rate = options.rate ?? 0.2;
  const g = Math.pow(10, gainChangeDb / 10);
  if (Math.abs(g - 1) < 0.1) return [...template];
  const totalBefore = sum(before);
  const minChange = (options.minChangeShare ?? 0.002) * totalBefore;
  const measured = template.map((t, k) => {
    const delta = (after[k] as number) - (before[k] as number);
    // A band where almost nothing changed says nothing about this input; keep the old value there.
    if (Math.abs(delta) < minChange) return null;
    return Math.max(0, delta / (g - 1));
  });
  const usable = measured.reduce<number>((s, m) => s + (m === null ? 0 : m), 0);
  if (!(usable > 0)) return [...template];
  // Rescale what was measured to the same total as the template bands it covers, then blend.
  const covered = template.reduce((s, t, k) => s + (measured[k] === null ? 0 : t), 0);
  const blended = template.map((t, k) => {
    const m = measured[k];
    return m === null || m === undefined ? t : (1 - rate) * t + rate * (m / usable) * covered;
  });
  return normalise(blended);
}
