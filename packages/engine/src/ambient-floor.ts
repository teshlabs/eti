/**
 * The ambient floor: how quiet this room gets, measured from the room itself. It is the 5th
 * percentile of 100 ms A-weighted levels over the last ten minutes, from frames that are not
 * clipping and not being handled. The program gate and the clarity measure both read it, so
 * "quiet" means the same thing everywhere in the engine.
 *
 * The 5th percentile and not the minimum, so one dropout does not set the floor; ten minutes and
 * not the whole service, so a room that gets noisier (a fan switching on) moves it.
 */

export interface AmbientFloor {
  /** Add the 100 ms A-weighted levels (dBFS) from one frame. `excluded` is true while the frame is clipping or handled. */
  push(levelsDbfs: readonly number[], excluded: boolean): void;
  /** The floor in dBFS (A-weighted), or null until enough room has been heard to say. */
  floorDbfs(): number | null;
  /** How many 100 ms frames the floor stands on now. */
  frames(): number;
  reset(): void;
}

export const FLOOR_SECONDS = 600;
const FRAME_SECONDS = 0.1;
export const FLOOR_PERCENTILE = 0.05;
/**
 * Ten seconds of room before a floor is claimed. Provisional: a shorter wait would let the first
 * loud second of a service become "the room".
 */
export const MIN_FLOOR_FRAMES = 100;
/** Below this a block is digital silence, not a reading of any room. */
const UNMEASURABLE_DBFS = -120;
/** The percentile is recomputed after this many new frames; ten minutes of frames sorted once a second is cheap. */
const RECOMPUTE_EVERY = 10;

export function createAmbientFloor(): AmbientFloor {
  const capacity = Math.round(FLOOR_SECONDS / FRAME_SECONDS);
  const ring = new Float64Array(capacity);
  let next = 0;
  let count = 0;
  let sinceCompute = Infinity;
  let cached: number | null = null;

  function compute(): number | null {
    if (count < MIN_FLOOR_FRAMES) return null;
    const sorted = Array.from(ring.subarray(0, count)).sort((a, b) => a - b);
    return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * FLOOR_PERCENTILE))] as number;
  }

  return {
    push(levelsDbfs, excluded) {
      if (excluded) return;
      for (const db of levelsDbfs) {
        if (!Number.isFinite(db) || db <= UNMEASURABLE_DBFS) continue;
        ring[next] = db;
        next = (next + 1) % capacity;
        count = Math.min(capacity, count + 1);
        sinceCompute++;
      }
    },
    floorDbfs() {
      if (cached === null || sinceCompute >= RECOMPUTE_EVERY) {
        cached = compute();
        sinceCompute = 0;
      }
      return cached;
    },
    frames: () => count,
    reset() {
      next = 0;
      count = 0;
      sinceCompute = Infinity;
      cached = null;
    },
  };
}
