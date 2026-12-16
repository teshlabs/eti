import { atDepth, instrumentNode, pathTo, type Depth, type InstrumentDetection } from "./instruments";

/**
 * Evidence for one entry from the three kinds of source, fused into one calibrated confidence, and
 * the depth that confidence supports. Each source is optional: with no trained head, no physics cue
 * and no line check, the rules alone still give an answer, and the output says which sources it used.
 */

export type Source = "rules" | "head" | "physics" | "venue";
export const SOURCES: readonly Source[] = ["rules", "head", "physics", "venue"];

export type Evidence = Partial<Record<Source, number>>;

/** Weights per source in log-odds space. Set from the bench, per entry; these defaults trust a trained head most and the rules least. */
export type Weights = Record<Source, number>;
export const DEFAULT_WEIGHTS: Weights = { rules: 1, head: 1.6, physics: 1.2, venue: 1.8 };

const EPS = 1e-4;
const logit = (p: number): number => {
  const c = Math.min(1 - EPS, Math.max(EPS, p));
  return Math.log(c / (1 - c));
};
const sigmoid = (x: number): number => 1 / (1 + Math.exp(-x));

export interface Fused {
  /** 0 to 1. */
  probability: number;
  used: Source[];
}

/**
 * Log-odds fusion: each source votes with its own evidence, away from "no idea" (0.5), scaled by its
 * weight, plus a prior. Sources that are missing do not vote, so a missing source never pulls the answer
 * toward "not playing". `prior` is the base rate in log-odds (a church band rarely has a gong).
 */
export function fuse(evidence: Evidence, weights: Weights = DEFAULT_WEIGHTS, priorLogit = -1): Fused {
  let sum = priorLogit;
  const used: Source[] = [];
  let totalWeight = 0;
  for (const s of SOURCES) {
    const p = evidence[s];
    if (p === undefined || !Number.isFinite(p)) continue;
    sum += weights[s] * logit(p);
    totalWeight += weights[s];
    used.push(s);
  }
  if (used.length === 0) return { probability: 0, used };
  // Dividing by the weight in use keeps one confident source from being drowned out by silent ones,
  // and the prior keeps a lone weak source from being believed.
  return { probability: sigmoid(sum / Math.max(1, totalWeight / 1.2)), used };
}

/** Platt scaling: p' = sigmoid(a * logit(p) + b). Fitted per entry on the validation split. */
export interface Platt {
  a: number;
  b: number;
}
export const IDENTITY: Platt = { a: 1, b: 0 };
export const applyPlatt = (p: number, platt: Platt): number => sigmoid(platt.a * logit(p) + platt.b);

/** Fits Platt scaling by gradient descent on log loss. Deterministic; small data, so no framework. */
export function fitPlatt(probabilities: readonly number[], labels: readonly boolean[], iterations = 400, rate = 0.1): Platt {
  if (probabilities.length !== labels.length || probabilities.length === 0) return IDENTITY;
  let a = 1;
  let b = 0;
  const n = probabilities.length;
  for (let it = 0; it < iterations; it++) {
    let ga = 0;
    let gb = 0;
    for (let i = 0; i < n; i++) {
      const x = logit(probabilities[i] as number);
      const err = sigmoid(a * x + b) - (labels[i] ? 1 : 0);
      ga += err * x;
      gb += err;
    }
    a -= (rate * ga) / n;
    b -= (rate * gb) / n;
  }
  return { a, b };
}

/** Expected calibration error: the average gap between stated confidence and how often it was right, over equal-width bins. */
export function expectedCalibrationError(probabilities: readonly number[], labels: readonly boolean[], bins = 10): number {
  const n = probabilities.length;
  if (n === 0) return 0;
  const count = new Array<number>(bins).fill(0);
  const conf = new Array<number>(bins).fill(0);
  const hit = new Array<number>(bins).fill(0);
  for (let i = 0; i < n; i++) {
    const p = probabilities[i] as number;
    const k = Math.min(bins - 1, Math.floor(p * bins));
    count[k] = (count[k] as number) + 1;
    conf[k] = (conf[k] as number) + p;
    hit[k] = (hit[k] as number) + (labels[i] ? 1 : 0);
  }
  let ece = 0;
  for (let k = 0; k < bins; k++) {
    const c = count[k] as number;
    if (c > 0) ece += (c / n) * Math.abs((conf[k] as number) / c - (hit[k] as number) / c);
  }
  return ece;
}

/** Confidence needed to report each depth. Deeper claims need more evidence. */
export interface DepthBars {
  family: number;
  instrument: number;
  part: number;
}
export const DEFAULT_BARS: DepthBars = { family: 0.4, instrument: 0.65, part: 0.85 };

/**
 * The deepest depth the evidence supports for a node, never deeper than the node declares it can reach.
 * "Drums" when unsure, "Drum kit" when surer, "Hi-hat" when sure. Null when even the family bar is missed.
 */
export function supportedDepth(id: string, confidence: number, bars: DepthBars = DEFAULT_BARS): Depth | null {
  const node = instrumentNode(id);
  if (!node) return null;
  const reach: Depth = node.depth === "part" ? "part" : node.reach;
  const order: Depth[] = ["family", "instrument", "part"];
  let best: Depth | null = null;
  for (const d of order) {
    if (order.indexOf(d) > order.indexOf(reach)) break;
    if (confidence >= bars[d]) best = d;
  }
  return best;
}

/** Cuts a detection to the depth its confidence supports, or drops it when it supports none. */
export function reportAtDepth(d: InstrumentDetection, bars: DepthBars = DEFAULT_BARS): InstrumentDetection | null {
  const depth = supportedDepth(d.id, d.confidence, bars);
  if (depth === null) return null;
  const node = pathTo(d.id).find((n) => n.depth === depth);
  if (!node) return null;
  return atDepth({ ...d, id: d.id }, depth);
}

/**
 * Keeps a chip from flickering between depths: a deeper depth is shown only after it has been supported
 * for `holdFrames` frames in a row, and a shallower one is taken at once (honesty first).
 */
export function createDepthSmoother(holdFrames = 3) {
  const state = new Map<string, { shown: Depth; pending: Depth | null; run: number }>();
  const rank = (d: Depth): number => ["family", "instrument", "part"].indexOf(d);
  return {
    update(key: string, supported: Depth | null): Depth | null {
      if (supported === null) {
        state.delete(key);
        return null;
      }
      const s = state.get(key);
      if (!s) {
        state.set(key, { shown: supported === "part" || supported === "instrument" ? "family" : supported, pending: supported, run: 1 });
        return state.get(key)!.shown;
      }
      if (rank(supported) <= rank(s.shown)) {
        s.shown = supported;
        s.pending = null;
        s.run = 0;
        return s.shown;
      }
      if (s.pending === supported) s.run++;
      else {
        s.pending = supported;
        s.run = 1;
      }
      if (s.run >= holdFrames) {
        s.shown = supported;
        s.pending = null;
        s.run = 0;
      }
      return s.shown;
    },
  };
}

/**
 * Venue enrolment: how well a frame's band levels (dB) match a template taught in this venue's line
 * check. Level is removed first, so it is the shape of the sound that is compared, not how loud it is.
 * Returns 0 to 1; 1 is the same shape.
 */
export function matchFingerprint(observedDb: readonly number[], templateDb: readonly number[]): number {
  if (observedDb.length !== templateDb.length || observedDb.length === 0) return 0;
  const centre = (v: readonly number[]): number[] => {
    const mean = v.reduce((a, b) => a + b, 0) / v.length;
    return v.map((x) => x - mean);
  };
  const a = centre(observedDb);
  const b = centre(templateDb);
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += (a[i] as number) * (b[i] as number);
    na += (a[i] as number) ** 2;
    nb += (b[i] as number) ** 2;
  }
  if (na === 0 || nb === 0) return 0;
  const cos = dot / Math.sqrt(na * nb);
  return Math.max(0, cos);
}
