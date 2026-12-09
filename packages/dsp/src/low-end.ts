import { createBandFilter } from "./band-filter";

/**
 * The low end of the room, split into what a volunteer can act on:
 *  - sub: how much energy sits in the 30 to 80 Hz region right now.
 *  - sustained bass: the level that is always there under the hits (held bass notes,
 *    a boomy room), found as the level the sub region stays above 90% of the time.
 *  - kick transients: short bursts well above that floor, counted as they happen.
 * "Too much sub" and "the kick is fine but the bass sits on everything" are different
 * fixes, so they must be told apart.
 */

export interface LowEndReading {
  /** Energy in the sub region over the last 400 ms, dBFS. */
  subDb: number;
  /** Level the sub region stays above 90% of the time over the last 3 s, dBFS. */
  sustainedDb: number;
  /** Loudest 50 ms of the last 3 s, dBFS. */
  peakDb: number;
  /** Peak over sustained, dB. A kick on a clean floor is large; steady bass is near zero. */
  punchDb: number;
  /** Kick-like onsets since the meter started. */
  kickCount: number;
  /** Seconds of sound held, up to 3. Sustained and peak are rough until this reaches about 1.5. */
  coveredSeconds: number;
}

export interface LowEndMeter {
  push(block: Float32Array): void;
  reading(): LowEndReading;
  reset(): void;
}

const SUB_LOW_HZ = 30;
const SUB_HIGH_HZ = 80;
const HOP_SECONDS = 0.01;
const HISTORY_HOPS = 300; // 3 s
const WINDOW_HOPS = 5; // 50 ms: three cycles of 60 Hz, so the phase of the wave barely matters
// The floor is read from a longer 100 ms window. At 40 Hz, 50 ms is only two cycles, and
// the ripple that leaves would make the floor read low.
const FLOOR_WINDOW_HOPS = 10;
const MOMENTARY_HOPS = 40;
const SUSTAINED_PERCENTILE = 0.1;
// A kick has to rise this far over the floor and over its own recent level to count.
const KICK_OVER_FLOOR_DB = 9;
const KICK_RISE_DB = 6;
const KICK_REFRACTORY_HOPS = 15;
const FLOOR_DB = -140;

const toDb = (power: number): number => (power > 1e-14 ? 10 * Math.log10(power) : FLOOR_DB);

export function createLowEndMeter(sampleRate: number): LowEndMeter {
  if (!(sampleRate >= 2000)) throw new RangeError("sampleRate must be at least 2000");
  const hopSamples = Math.max(1, Math.round(sampleRate * HOP_SECONDS));
  let filter = createBandFilter(SUB_LOW_HZ, SUB_HIGH_HZ, sampleRate);

  const hops = new Float64Array(HISTORY_HOPS); // mean square of each 10 ms hop
  const levels = new Float64Array(HISTORY_HOPS); // 50 ms moving level of each hop, in dB
  const floorLevels = new Float64Array(HISTORY_HOPS); // 100 ms moving level, for the sustained floor
  const scratch = new Float64Array(HISTORY_HOPS);
  let count = 0;
  let head = 0;
  let sum = 0;
  let inHop = 0;
  let kickCount = 0;
  let sinceKick = KICK_REFRACTORY_HOPS;

  const at = (arr: Float64Array, back: number): number => arr[(head - 1 - back + HISTORY_HOPS * 2) % HISTORY_HOPS] as number;

  function finishHop(): void {
    hops[head] = sum / hopSamples;
    sum = 0;
    inHop = 0;
    head = (head + 1) % HISTORY_HOPS;
    count = Math.min(count + 1, HISTORY_HOPS);
    sinceKick++;

    let windowPower = 0;
    const n = Math.min(WINDOW_HOPS, count);
    for (let i = 0; i < n; i++) windowPower += at(hops, i);
    const level = toDb(windowPower / n);
    levels[(head - 1 + HISTORY_HOPS) % HISTORY_HOPS] = level;
    let floorPower = 0;
    const f = Math.min(FLOOR_WINDOW_HOPS, count);
    for (let i = 0; i < f; i++) floorPower += at(hops, i);
    floorLevels[(head - 1 + HISTORY_HOPS) % HISTORY_HOPS] = toDb(floorPower / f);

    if (count > WINDOW_HOPS + 3 && sinceKick >= KICK_REFRACTORY_HOPS) {
      const floor = sustainedDb();
      const before = Math.min(at(levels, 3), at(levels, 4), at(levels, 5));
      if (level > floor + KICK_OVER_FLOOR_DB && level - before > KICK_RISE_DB) {
        kickCount++;
        sinceKick = 0;
      }
    }
  }

  function sustainedDb(): number {
    const n = count;
    for (let i = 0; i < n; i++) scratch[i] = at(floorLevels, i);
    const view = scratch.subarray(0, n);
    view.sort();
    return view[Math.min(n - 1, Math.floor(n * SUSTAINED_PERCENTILE))] as number;
  }

  return {
    push(block) {
      for (let i = 0; i < block.length; i++) {
        const y = filter.step(block[i] as number);
        sum += y * y;
        if (++inHop === hopSamples) finishHop();
      }
    },
    reading() {
      if (count === 0) {
        return { subDb: FLOOR_DB, sustainedDb: FLOOR_DB, peakDb: FLOOR_DB, punchDb: 0, kickCount, coveredSeconds: 0 };
      }
      let momentary = 0;
      const m = Math.min(MOMENTARY_HOPS, count);
      for (let i = 0; i < m; i++) momentary += at(hops, i);
      let peak = FLOOR_DB;
      for (let i = 0; i < count; i++) peak = Math.max(peak, at(levels, i));
      const sustained = sustainedDb();
      return {
        subDb: toDb(momentary / m),
        sustainedDb: sustained,
        peakDb: peak,
        punchDb: peak - sustained,
        kickCount,
        coveredSeconds: count * HOP_SECONDS,
      };
    },
    reset() {
      filter = createBandFilter(SUB_LOW_HZ, SUB_HIGH_HZ, sampleRate);
      hops.fill(0);
      levels.fill(0);
      floorLevels.fill(0);
      count = 0;
      head = 0;
      sum = 0;
      inHop = 0;
      kickCount = 0;
      sinceKick = KICK_REFRACTORY_HOPS;
    },
  };
}
