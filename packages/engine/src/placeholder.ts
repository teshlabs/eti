/**
 * Placeholder engine. It only reports level per block, so the replay tool and the
 * live app share one interface before the real layers exist. The real engine
 * (guard, measure, recognise, understand, decide) replaces the body, not the shape.
 */

export interface BlockReport {
  /** Start of the block, seconds from the start of the input. */
  timeSeconds: number;
  /** Samples in the block. */
  samples: number;
  /** Highest absolute sample, 0 to 1. */
  peak: number;
  /** RMS level in dB relative to full scale. Negative infinity for silence. */
  rmsDbfs: number;
}

export interface Engine {
  readonly sampleRate: number;
  /** Feed the next block of mono samples, in order. Blocks may differ in length. */
  process(block: Float32Array): BlockReport;
}

export function createPlaceholderEngine(sampleRate: number): Engine {
  if (!(sampleRate > 0)) throw new RangeError("sampleRate must be positive");
  let consumed = 0;
  return {
    sampleRate,
    process(block) {
      let peak = 0;
      let sum = 0;
      for (let i = 0; i < block.length; i++) {
        const v = block[i] ?? 0;
        peak = Math.max(peak, Math.abs(v));
        sum += v * v;
      }
      const rms = block.length === 0 ? 0 : Math.sqrt(sum / block.length);
      const report: BlockReport = {
        timeSeconds: consumed / sampleRate,
        samples: block.length,
        peak,
        rmsDbfs: rms === 0 ? Number.NEGATIVE_INFINITY : 20 * Math.log10(rms),
      };
      consumed += block.length;
      return report;
    },
  };
}
