/**
 * When one input's balance estimate may be believed. Three of the four conditions live here, because
 * they come from the estimate itself:
 *
 *  - its own reconstruction is good: under 25 percent of the energy in the bands that carry its sound is
 *    left unexplained;
 *  - the estimate has been steady for 8 seconds: its standard deviation over that time is under 1.5 dB.
 *
 * The other two are not the estimate's to judge and belong to the engine: the recogniser says the
 * instrument is present, and the input was taught in this setup. A wrong estimate that looks sure of
 * itself is worse than none, so an input that fails any of these says "Not sure".
 */

import { RESIDUAL_TRUST } from "./shapes";

export const STABLE_SECONDS = 8;
export const STABLE_STD_DB = 1.5;
/** Estimates are taken about once a second; fewer than this many in the 8 seconds is too few to call steady. */
const MIN_POINTS = 6;

export interface InputTrust {
  /** One estimate of the input's level (dB, any steady reference) and its own residual, at a time in seconds. Returns whether it is trusted now. */
  push(timeSeconds: number, levelDb: number | null, residual: number): boolean;
  /** The standard deviation of the last 8 seconds of estimates, or null with too few. */
  spreadDb(): number | null;
  reset(): void;
}

export function createInputTrust(): InputTrust {
  let points: Array<{ t: number; db: number }> = [];

  const spread = (): number | null => {
    if (points.length < MIN_POINTS) return null;
    const mean = points.reduce((s, p) => s + p.db, 0) / points.length;
    return Math.sqrt(points.reduce((s, p) => s + (p.db - mean) ** 2, 0) / points.length);
  };

  return {
    push(t, levelDb, residual) {
      // A reading that cannot be taken breaks the run: steadiness is counted from when the input was last measurable.
      if (levelDb === null || !Number.isFinite(levelDb)) {
        points = [];
        return false;
      }
      points.push({ t, db: levelDb });
      points = points.filter((p) => p.t > t - STABLE_SECONDS);
      const sd = spread();
      const wellExplained = residual < RESIDUAL_TRUST;
      // Steady for the whole 8 seconds, not for the last few: the oldest point must reach back almost that far.
      const spans = (points[0] as { t: number }).t <= t - STABLE_SECONDS + 1.5;
      return wellExplained && spans && sd !== null && sd < STABLE_STD_DB;
    },
    spreadDb: spread,
    reset() {
      points = [];
    },
  };
}
