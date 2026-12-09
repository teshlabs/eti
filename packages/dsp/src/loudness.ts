import { createKWeightingFilter } from "./k-weighting";

/**
 * Momentary (400 ms) and short-term (3 s) loudness in LUFS per ITU-R BS.1770 for a
 * single channel, which is what the phone's one microphone gives.
 *
 * The standard measures 400 ms windows stepped every 100 ms, so the meter keeps a
 * ring of 100 ms mean squares and averages the latest 4 or 30. Until a window has
 * filled, the readings average whatever blocks exist, so the display has a value from
 * the first 100 ms. Gating belongs to integrated loudness, which a live meter does
 * not need.
 */
export interface LoudnessMeter {
  /** Feed mono samples of any length. */
  push(block: Float32Array): void;
  /** LUFS over the latest 400 ms. Negative infinity before the first 100 ms or in silence. */
  momentaryLufs(): number;
  /** LUFS over the latest 3 s. */
  shortTermLufs(): number;
}

const BLOCK_SECONDS = 0.1;
const MOMENTARY_BLOCKS = 4;
const SHORT_TERM_BLOCKS = 30;
// BS.1770 offset that makes a full-scale 997 Hz sine on one channel read -3.01 LUFS.
const LUFS_OFFSET = -0.691;

export function createLoudnessMeter(sampleRate: number): LoudnessMeter {
  const filter = createKWeightingFilter(sampleRate);
  const blockSamples = Math.round(sampleRate * BLOCK_SECONDS);
  const ring = new Float64Array(SHORT_TERM_BLOCKS);
  let count = 0;
  let head = 0;
  let sum = 0;
  let inBlock = 0;

  const lufsOver = (blocks: number): number => {
    const n = Math.min(blocks, count);
    if (n === 0) return Number.NEGATIVE_INFINITY;
    let total = 0;
    for (let i = 1; i <= n; i++) total += ring[(head - i + SHORT_TERM_BLOCKS) % SHORT_TERM_BLOCKS] as number;
    const meanSquare = total / n;
    return meanSquare > 0 ? LUFS_OFFSET + 10 * Math.log10(meanSquare) : Number.NEGATIVE_INFINITY;
  };

  return {
    push(block) {
      for (let i = 0; i < block.length; i++) {
        const y = filter.step(block[i] as number);
        sum += y * y;
        inBlock++;
        if (inBlock === blockSamples) {
          ring[head] = sum / blockSamples;
          head = (head + 1) % SHORT_TERM_BLOCKS;
          count = Math.min(count + 1, SHORT_TERM_BLOCKS);
          sum = 0;
          inBlock = 0;
        }
      }
    },
    momentaryLufs: () => lufsOver(MOMENTARY_BLOCKS),
    shortTermLufs: () => lufsOver(SHORT_TERM_BLOCKS),
  };
}
