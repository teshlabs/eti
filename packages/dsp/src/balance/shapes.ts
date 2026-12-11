import { createRng } from "../testing/random";
import { bandPower, normalise, powerToLevelDb, solveWeights } from "./nmf";

/**
 * Several spectral shapes per input instead of one. A voice has vowels, a keyboard has chords and
 * registers, a drum kit has a kick and a snare: no single curve covers them, and a single curve
 * is what made a different patch on the same keyboard read as a different balance. Each input
 * is taught as K shapes found by non-negative factorisation (KL divergence, fixed seed, so the same
 * recording always gives the same shapes). The room's own noise is taught the same way from a few
 * seconds of silence and given its own shapes, so hiss is explained and not mistaken for an instrument.
 */

export const SHAPES_PER_INPUT = 4;
export const SHAPES_FOR_BACKGROUND = 2;
export const LEARN_ITERATIONS = 200;
export const LEARN_SEED = 20240611;

const EPS = 1e-12;

export interface ShapeOptions {
  /** Shapes to find. Fewer are returned when there are fewer frames than that. */
  k?: number;
  iterations?: number;
  seed?: number;
}

/**
 * K shapes (each summing to one) that together explain the frames, by multiplicative updates on the
 * Kullback-Leibler divergence. Frames are band levels in dB.
 */
export function learnShapes(frames: ReadonlyArray<readonly number[]>, options: ShapeOptions = {}): number[][] {
  const powers = frames.map((f) => bandPower(f)).filter((p) => p.reduce((s, x) => s + x, 0) > 0);
  if (powers.length === 0) throw new RangeError("Learning shapes needs at least one frame with some energy in it");
  const bands = (powers[0] as number[]).length;
  const t = powers.length;
  const k = Math.max(1, Math.min(options.k ?? SHAPES_PER_INPUT, t));
  const iterations = options.iterations ?? LEARN_ITERATIONS;
  // Work at a sensible scale; shapes are normalised in the end so this does not matter to the answer.
  const scale = powers.reduce((s, p) => s + p.reduce((a, b) => a + b, 0), 0) / (t * bands);
  const v = powers.map((p) => p.map((x) => x / scale));
  const rng = createRng(options.seed ?? LEARN_SEED);
  const w: number[][] = Array.from({ length: k }, () => Array.from({ length: bands }, () => 0.5 + rng()));
  const h: number[][] = Array.from({ length: k }, () => Array.from({ length: t }, () => 0.5 + rng()));
  const model = Array.from({ length: t }, () => new Array<number>(bands).fill(0));

  const rebuild = (): void => {
    for (let f = 0; f < t; f++) {
      const row = model[f] as number[];
      for (let b = 0; b < bands; b++) {
        let m = 0;
        for (let i = 0; i < k; i++) m += ((w[i] as number[])[b] as number) * ((h[i] as number[])[f] as number);
        row[b] = m + EPS;
      }
    }
  };

  for (let it = 0; it < iterations; it++) {
    rebuild();
    for (let i = 0; i < k; i++) {
      const wi = w[i] as number[];
      const hi = h[i] as number[];
      const wsum = wi.reduce((s, x) => s + x, 0);
      for (let f = 0; f < t; f++) {
        let g = 0;
        for (let b = 0; b < bands; b++) g += (wi[b] as number) * (((v[f] as number[])[b] as number) / ((model[f] as number[])[b] as number));
        hi[f] = (hi[f] as number) * (g / (wsum + EPS));
      }
    }
    rebuild();
    for (let i = 0; i < k; i++) {
      const wi = w[i] as number[];
      const hi = h[i] as number[];
      const hsum = hi.reduce((s, x) => s + x, 0);
      for (let b = 0; b < bands; b++) {
        let g = 0;
        for (let f = 0; f < t; f++) g += (hi[f] as number) * (((v[f] as number[])[b] as number) / ((model[f] as number[])[b] as number));
        wi[b] = (wi[b] as number) * (g / (hsum + EPS));
      }
      // Keep each shape at unit sum and move its scale into the weights, so the two cannot trade places.
      const total = wi.reduce((s, x) => s + x, 0) + EPS;
      for (let b = 0; b < bands; b++) wi[b] = (wi[b] as number) / total;
      for (let f = 0; f < t; f++) hi[f] = (hi[f] as number) * total;
    }
  }
  // A shape that ended up with no energy explains nothing; leave it out.
  const used = w.filter((_, i) => (h[i] as number[]).reduce((s, x) => s + x, 0) > 1e-6 * t);
  return (used.length > 0 ? used : w).map((s) => normalise(s));
}

export interface MixInput {
  shapes: ReadonlyArray<readonly number[]>;
}

export interface MixEstimate {
  /** Power of each input in the room: the sum of the weights of its shapes. */
  weights: number[];
  /** Level of each input in dB, on the scale of the band levels it was heard in. */
  levelDb: number[];
  /** Level of each input in dB relative to the reference input. */
  relativeDb: number[];
  /**
   * Share of the energy that the shapes could not explain, counted only in the bands that hold 80
   * percent of what the taught inputs put out. Bands where nothing taught was ever loud say nothing about whether the mix is understood.
   */
  residual: number;
  /** 0 to 1, falling as the residual grows. 0.6 is the line for trusting the estimate. */
  confidence: number;
  /**
   * The same measure for each input on its own: how much of the observed energy is left unexplained in the
   * bands where that input's own shapes carry 80 percent of their energy. An input is trusted only when its
   * own bands are understood, whatever the rest of the mix does.
   */
  inputResidual: number[];
  /** Power the room's own noise shapes took. */
  backgroundPower: number;
  /** Share of each input's power sitting in its single strongest shape: a high value on an input that should be varied is a warning. */
  shapeWeights: number[][];
}

export const RESIDUAL_TRUST = 0.25;
const ENERGY_SHARE = 0.8;

/**
 * Explain the spectra of a few seconds (band levels in dB, one array per frame) as taught inputs plus
 * the room's noise, and return each input's level against the reference. Every frame is fitted on its
 * own, because a voice changes vowel and a keyboard changes chord from one tenth of a second to the
 * next, and a fit to the average of them must explain a blur no instrument ever made. The powers are
 * then added up, which is how sound adds.
 */
export function estimateMix(framesDb: ReadonlyArray<readonly number[]> | readonly number[], inputs: readonly MixInput[], background: ReadonlyArray<readonly number[]>, reference: number, options: { iterations?: number; pairBands?: boolean } = {}): MixEstimate {
  const frames: ReadonlyArray<readonly number[]> = typeof framesDb[0] === "number" ? [framesDb as readonly number[]] : (framesDb as ReadonlyArray<readonly number[]>);
  const templates: Array<readonly number[]> = [];
  const owner: number[] = [];
  inputs.forEach((input, i) => {
    for (const s of input.shapes) {
      templates.push(s);
      owner.push(i);
    }
  });
  for (const s of background) {
    templates.push(s);
    owner.push(-1);
  }
  const bands = (frames[0] as readonly number[] | undefined)?.length ?? 0;
  const totalWeights = new Array<number>(templates.length).fill(0);
  const power = new Array<number>(bands).fill(0);
  let warm: number[] | undefined;
  for (const f of frames) {
    const p = bandPower(f);
    const solved = solveWeights(p, templates, { iterations: options.iterations ?? 300, warmStart: warm });
    warm = solved.weights;
    solved.weights.forEach((w, j) => (totalWeights[j] = (totalWeights[j] as number) + w));
    for (let b = 0; b < bands; b++) power[b] = (power[b] as number) + (p[b] as number);
  }
  const weights = new Array<number>(inputs.length).fill(0);
  const shapeWeights: number[][] = inputs.map(() => []);
  let backgroundPower = 0;
  totalWeights.forEach((wt, j) => {
    const o = owner[j] as number;
    if (o >= 0) {
      weights[o] = (weights[o] as number) + wt;
      (shapeWeights[o] as number[]).push(wt);
    } else backgroundPower += wt;
  });

  // The misfit is judged on third-octave sums (pairs of the sixth-octave bands). A harmonic voice puts a partial in one
  // sixth-octave band or the next as its pitch moves, which no handful of shapes can follow, but it is the same sound;
  // a wrong mix moves energy by more than a band's width. Where the bands are a third-octave grid already, nothing is paired.
  const pair = (v: readonly number[]): number[] => {
    if (!options.pairBands) return [...v];
    const out: number[] = [];
    for (let b = 0; b < v.length; b += 2) out.push((v[b] as number) + ((v[b + 1] as number | undefined) ?? 0));
    return out;
  };
  const powerJudged = pair(power);
  const judged = powerJudged.length;
  // Where do the taught inputs put their energy? The bands holding 80 percent of it are the ones that must be explained.
  const energy = new Array<number>(judged).fill(0);
  totalWeights.forEach((wt, j) => {
    if ((owner[j] as number) < 0) return;
    const s = pair(templates[j] as readonly number[]);
    for (let b = 0; b < judged; b++) energy[b] = (energy[b] as number) + wt * (s[b] as number);
  });
  const order = energy.map((e, b) => ({ e, b })).sort((a, c) => c.e - a.e);
  const totalEnergy = energy.reduce((s, x) => s + x, 0);
  const chosen: number[] = [];
  let acc = 0;
  for (const { e, b } of order) {
    if (acc >= ENERGY_SHARE * totalEnergy && chosen.length > 0) break;
    chosen.push(b);
    acc += e;
  }
  let err = 0;
  let seen = 0;
  const paired = templates.map((t) => pair(t));
  for (const b of chosen) {
    let m = 0;
    totalWeights.forEach((wt, j) => (m += wt * ((paired[j] as number[])[b] as number)));
    err += Math.abs((powerJudged[b] as number) - m);
    seen += powerJudged[b] as number;
  }
  const residual = seen > 0 ? Math.min(1, err / seen) : 1;
  // Each input judged on the bands that matter to it: those holding 80 percent of what its own shapes put out.
  const inputResidual = inputs.map((_, i) => {
    const own = new Array<number>(judged).fill(0);
    totalWeights.forEach((wt, j) => {
      if (owner[j] !== i) return;
      const s = paired[j] as number[];
      for (let b = 0; b < judged; b++) own[b] = (own[b] as number) + wt * (s[b] as number);
    });
    const ownTotal = own.reduce((a, x) => a + x, 0);
    if (!(ownTotal > 0)) return 1;
    const picked: number[] = [];
    let got = 0;
    for (const { e, b } of own.map((e, b) => ({ e, b })).sort((a, c) => c.e - a.e)) {
      if (got >= ENERGY_SHARE * ownTotal && picked.length > 0) break;
      picked.push(b);
      got += e;
    }
    let miss = 0;
    let all = 0;
    for (const b of picked) {
      let m = 0;
      totalWeights.forEach((wt, j) => (m += wt * ((paired[j] as number[])[b] as number)));
      miss += Math.abs((powerJudged[b] as number) - m);
      all += powerJudged[b] as number;
    }
    return all > 0 ? Math.min(1, miss / all) : 1;
  });
  const levelDb = weights.map(powerToLevelDb);
  const ref = levelDb[reference] ?? Number.NEGATIVE_INFINITY;
  const relativeDb = levelDb.map((l) => (Number.isFinite(l) && Number.isFinite(ref) ? l - ref : Number.NEGATIVE_INFINITY));
  return { weights, levelDb, relativeDb, residual, inputResidual, confidence: Math.max(0, Math.min(1, 1 - residual / 0.625)), backgroundPower, shapeWeights };
}
