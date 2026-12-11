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
  /**
   * The floor in dBFS (A-weighted), or null until enough room has been heard to say. A quiet stretch the room showed
   * wins; with none, the soundcheck seed; with neither, the 5th percentile of what was heard, which in a room that
   * never got quiet is only the level of the service.
   */
  floorDbfs(): number | null;
  /** The silence level measured in the soundcheck, used until the room shows a quiet stretch of its own. Null clears it. */
  seed(dbfs: number | null): void;
  /** True once the last ten minutes held a quiet stretch: the 5th percentile sits more than 6 dB under the median. */
  quietSeen(): boolean;
  /** True when the floor is a real measure of quiet: a quiet stretch was seen, or a soundcheck silence was seeded. */
  floorIsQuiet(): boolean;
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
/**
 * The 5th percentile must sit this far under the median to count as a quiet stretch. Provisional: steady worship
 * moves only a few dB around its median, a room that really got quiet moves far more.
 */
export const QUIET_GAP_DB = 6;

export function createAmbientFloor(): AmbientFloor {
  const capacity = Math.round(FLOOR_SECONDS / FRAME_SECONDS);
  const ring = new Float64Array(capacity);
  let next = 0;
  let count = 0;
  let sinceCompute = Infinity;
  let cached: number | null = null;
  let quiet = false;
  let seeded: number | null = null;

  function compute(): number | null {
    quiet = false;
    if (count < MIN_FLOOR_FRAMES) return null;
    const sorted = Array.from(ring.subarray(0, count)).sort((a, b) => a - b);
    const low = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * FLOOR_PERCENTILE))] as number;
    const middle = sorted[Math.floor(sorted.length / 2)] as number;
    quiet = middle - low > QUIET_GAP_DB;
    return low;
  }

  function refresh(): void {
    if (cached === null || sinceCompute >= RECOMPUTE_EVERY) {
      cached = compute();
      sinceCompute = 0;
    }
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
      refresh();
      if (quiet) return cached;
      return seeded ?? cached;
    },
    floorIsQuiet() {
      refresh();
      return quiet || seeded !== null;
    },
    seed(dbfs) {
      seeded = dbfs !== null && Number.isFinite(dbfs) ? dbfs : null;
    },
    quietSeen() {
      refresh();
      return quiet;
    },
    frames: () => count,
    reset() {
      next = 0;
      count = 0;
      sinceCompute = Infinity;
      cached = null;
      quiet = false;
    },
  };
}
