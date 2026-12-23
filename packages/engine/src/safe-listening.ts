/**
 * Safe listening for the congregation, by the World Health Organization's standard for venues and
 * events (Global standard for safe listening venues and events, 2022): the sound level averaged over any
 * 15 minutes should stay at or under 100 dB(A) where the audience is.
 *
 * This keeps that rolling 15-minute average from one A-weighted level a second, and says how far the
 * room has to come down, now, so the average over the next stretch stays under the limit. It needs real
 * dB(A), so it reads nothing from a phone that has not been checked against a sound meter.
 */

/** WHO's limit on the 15-minute average, dB(A). */
export const WHO_LAEQ_15_DB = 100;
export const WHO_WINDOW_SECONDS = 15 * 60;
/** Advice aims this far under the limit, so a loud song after the advice does not push straight over. */
export const SAFE_MARGIN_DB = 1;

export interface SafeListeningReading {
  /** The average over the last 15 minutes (or since listening began, when shorter), dB(A). */
  laeq15Db: number;
  /** Seconds that average covers. */
  coveredSeconds: number;
  /** The average is over the limit. */
  over: boolean;
  /**
   * How much the room must come down now, dB, so that if it stays there for the next `aheadSeconds` the
   * 15-minute average ends at or under the limit (less the margin). 0 when no drop is needed.
   */
  dropDb: number;
  /** The stretch the drop is worked out for, seconds: the one asked for, or longer when that is too short. */
  aheadSeconds: number;
}

export interface SafeListeningTracker {
  /** One second of A-weighted level, dB(A), calibrated. */
  push(levelDbA: number): SafeListeningReading;
  reset(): void;
}

export function createSafeListening(options: { aheadSeconds?: number } = {}): SafeListeningTracker {
  const ahead = options.aheadSeconds ?? 120;
  if (!(ahead > 0 && ahead <= WHO_WINDOW_SECONDS)) throw new RangeError("aheadSeconds must be between 0 and 15 minutes");
  // One second's energy per slot, a ring of the last 15 minutes.
  const energy = new Float64Array(WHO_WINDOW_SECONDS);
  let count = 0;
  let at = 0;
  let sum = 0;
  return {
    push(levelDbA) {
      const e = Number.isFinite(levelDbA) ? Math.pow(10, levelDbA / 10) : 0;
      sum += e - (count >= WHO_WINDOW_SECONDS ? (energy[at] as number) : 0);
      energy[at] = e;
      at = (at + 1) % WHO_WINDOW_SECONDS;
      count = Math.min(count + 1, WHO_WINDOW_SECONDS);
      const covered = count;
      const laeq = 10 * Math.log10(Math.max(sum, 1e-30) / covered);
      // Over the next stretch the oldest seconds of the window drop out. What stays, plus the stretch at a
      // new level L, must average to the target. If no level over the asked stretch is low enough (the
      // room has been far over for a long time), the stretch is lengthened until one is; by 15 minutes
      // everything now in the window has left it, so there is always an answer.
      const window = WHO_WINDOW_SECONDS;
      const target = Math.pow(10, (WHO_LAEQ_15_DB - SAFE_MARGIN_DB) / 10);
      let dropDb = 0;
      let used = ahead;
      for (const stretch of [ahead, 300, 600, window].filter((s) => s >= ahead)) {
        const leaving = Math.max(0, covered + stretch - window);
        let stays = 0;
        for (let i = 0; i < covered - leaving; i++) stays += energy[(at - 1 - i + 2 * window) % window] as number;
        const span = Math.min(window, covered - leaving + stretch);
        const room = target * span - stays;
        used = stretch;
        if (room > 0) {
          dropDb = Math.max(0, levelDbA - 10 * Math.log10(room / stretch));
          break;
        }
      }
      return { laeq15Db: laeq, coveredSeconds: covered, over: laeq > WHO_LAEQ_15_DB, dropDb, aheadSeconds: used };
    },
    reset() {
      energy.fill(0);
      count = 0;
      at = 0;
      sum = 0;
    },
  };
}
