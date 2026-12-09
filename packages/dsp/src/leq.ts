import { createWeightingFilter, type WeightingKind } from "./weighting";
import type { Biquad } from "./biquad";

/**
 * Equivalent continuous level (Leq): the steady level that would carry the same energy
 * as the real, changing sound over a period. It is what hearing-safety limits and "how
 * loud was the service" are judged by, so it averages energy, not decibels: ten
 * minutes at 100 dB and ten at 70 dB is 97 dB, not 85.
 *
 * Memory is fixed. Energy is kept as one mean square per second for the last hour, so
 * a three-hour service costs the same as a minute.
 *
 * Levels are in dB relative to full scale. The app adds the per-phone calibration
 * offset to turn them into dB SPL.
 */

export type LeqWeighting = WeightingKind | "Z";

export interface LeqOptions {
  sampleRate: number;
  /** A or C weighting, or Z for none. */
  weighting: LeqWeighting;
}

export interface LeqLevels {
  /** Leq over the last 1, 10 and 60 minutes, in dB. Negative infinity before any sound or in silence. */
  leq1: number;
  leq10: number;
  leq60: number;
  /** Seconds of sound the meter holds, up to 3600. Below a window's length, that window averages what exists. */
  coveredSeconds: number;
}

export interface LeqMeter {
  /** Feed mono samples of any length. */
  push(block: Float32Array): void;
  levels(): LeqLevels;
  reset(): void;
}

const HISTORY_SECONDS = 3600;

const toDb = (meanSquare: number): number => (meanSquare > 0 ? 10 * Math.log10(meanSquare) : Number.NEGATIVE_INFINITY);

export function createLeqMeter(options: LeqOptions): LeqMeter {
  const { sampleRate, weighting } = options;
  if (!(sampleRate > 0)) throw new RangeError("sampleRate must be positive");
  const secondSamples = Math.round(sampleRate);
  const makeFilter = (): Biquad | null => (weighting === "Z" ? null : createWeightingFilter(weighting, sampleRate));
  let filter = makeFilter();

  // Mean square of each completed second, newest at (head - 1).
  const seconds = new Float64Array(HISTORY_SECONDS);
  let completed = 0;
  let head = 0;
  let partialSum = 0;
  let partialCount = 0;

  /** Mean square over the last `window` seconds, with the current partial second counted at its true length. */
  function meanSquare(window: number): number {
    const partialSeconds = partialCount / secondSamples;
    const available = completed + partialSeconds;
    if (available === 0) return 0;
    const span = Math.min(window, available);
    let energy = partialSum / secondSamples;
    let covered = partialSeconds;
    const whole = Math.floor(Math.max(0, span - partialSeconds));
    for (let i = 1; i <= whole && i <= completed; i++) {
      energy += seconds[(head - i + HISTORY_SECONDS) % HISTORY_SECONDS] as number;
      covered += 1;
    }
    // The oldest second counts only for the part that falls inside the window.
    const rest = span - covered;
    if (rest > 1e-9 && whole < completed) {
      energy += rest * (seconds[(head - whole - 1 + HISTORY_SECONDS) % HISTORY_SECONDS] as number);
      covered += rest;
    }
    return energy / covered;
  }

  return {
    push(block) {
      for (let i = 0; i < block.length; i++) {
        const x = filter ? filter.step(block[i] as number) : (block[i] as number);
        partialSum += x * x;
        partialCount++;
        if (partialCount === secondSamples) {
          seconds[head] = partialSum / secondSamples;
          head = (head + 1) % HISTORY_SECONDS;
          completed = Math.min(completed + 1, HISTORY_SECONDS);
          partialSum = 0;
          partialCount = 0;
        }
      }
    },
    levels() {
      return {
        leq1: toDb(meanSquare(60)),
        leq10: toDb(meanSquare(600)),
        leq60: toDb(meanSquare(3600)),
        coveredSeconds: Math.min(HISTORY_SECONDS, completed + partialCount / secondSamples),
      };
    },
    reset() {
      filter = makeFilter();
      seconds.fill(0);
      completed = 0;
      head = 0;
      partialSum = 0;
      partialCount = 0;
    },
  };
}
