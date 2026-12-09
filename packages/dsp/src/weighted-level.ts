import { createWeightingFilter, type WeightingKind } from "./weighting";
import type { Biquad } from "./biquad";

/**
 * Sound level with an exponential time constant, the way a sound level meter reads:
 * Fast is 0.125 s, Slow is 1 s. This is the "how loud is it right now" number, between
 * the instant block level (too jumpy to read) and Leq (too slow to follow a song).
 */

export interface WeightedLevelOptions {
  sampleRate: number;
  /** A or C weighting, or Z for none. */
  weighting: WeightingKind | "Z";
  timeConstantSeconds: number;
}

export interface WeightedLevelMeter {
  push(block: Float32Array): void;
  /** Level in dB relative to full scale; negative infinity for silence or before any sound. */
  levelDb(): number;
  reset(): void;
}

export function createWeightedLevelMeter(options: WeightedLevelOptions): WeightedLevelMeter {
  const { sampleRate, weighting, timeConstantSeconds } = options;
  if (!(sampleRate > 0) || !(timeConstantSeconds > 0)) {
    throw new RangeError("sampleRate and timeConstantSeconds must be positive");
  }
  const alpha = 1 - Math.exp(-1 / (timeConstantSeconds * sampleRate));
  const make = (): Biquad | null => (weighting === "Z" ? null : createWeightingFilter(weighting, sampleRate));
  let filter = make();
  let meanSquare = 0;
  let seen = false;

  return {
    push(block) {
      for (let i = 0; i < block.length; i++) {
        const x = filter ? filter.step(block[i] as number) : (block[i] as number);
        const p = x * x;
        // Start from the first sample's power, so the reading is not dragged up from zero.
        meanSquare = seen ? meanSquare + alpha * (p - meanSquare) : p;
        seen = true;
      }
    },
    levelDb: () => (meanSquare > 0 ? 10 * Math.log10(meanSquare) : Number.NEGATIVE_INFINITY),
    reset() {
      filter = make();
      meanSquare = 0;
      seen = false;
    },
  };
}
