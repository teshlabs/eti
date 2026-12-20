/**
 * Holds what the Live screen says steady. The meters may move every frame, but a word, a headline or a
 * tile's verdict changes only once the new reading has held for a few seconds, so the screen does not
 * change every two seconds (Daniel, 19 Dec 2026). An urgent reading, such as feedback ringing, shows at
 * once, and leaving it is quick too, so an alarm never outlives the sound that raised it by much.
 */

export interface SteadyOptions<T> {
  /** What counts as the same reading: two values with one key are one reading whose details may move. */
  key: (value: T) => string;
  /** Seconds a new reading must hold before it is shown. */
  holdSeconds: number;
  /** A brief return of the shown reading inside a new one does not restart the wait, up to this many seconds. */
  graceSeconds?: number;
  /** Readings shown the moment they appear. */
  urgent?: (value: T) => boolean;
  /** Seconds a new reading must hold to replace an urgent one. */
  leaveUrgentSeconds?: number;
}

export interface Steady<T> {
  /** Feed the reading at `timeSeconds`; returns the one to show. */
  update(timeSeconds: number, value: T): T;
  reset(): void;
}

export function createSteady<T>(options: SteadyOptions<T>): Steady<T> {
  const grace = options.graceSeconds ?? 1;
  const leaveUrgent = options.leaveUrgentSeconds ?? 1;
  let shown: T | undefined;
  let shownKey: string | null = null;
  let candidateKey: string | null = null;
  let candidateSince = 0;
  let candidateSeen = 0;

  function show(value: T, key: string): T {
    shown = value;
    shownKey = key;
    candidateKey = null;
    return value;
  }

  return {
    update(t, value) {
      const key = options.key(value);
      if (shownKey === null || shown === undefined) return show(value, key);
      if (key === shownKey) {
        // A short return of the shown reading is part of the change still going on, a long one ends it.
        if (candidateKey !== null && t - candidateSeen > grace) candidateKey = null;
        // The details of the shown reading, such as the amount in a fix, stay current.
        shown = value;
        return value;
      }
      if (options.urgent?.(value) === true) return show(value, key);
      if (key !== candidateKey) {
        candidateKey = key;
        candidateSince = t;
      }
      candidateSeen = t;
      const wait = options.urgent?.(shown) === true ? leaveUrgent : options.holdSeconds;
      if (t - candidateSince >= wait) return show(value, key);
      return shown;
    },
    reset() {
      shown = undefined;
      shownKey = null;
      candidateKey = null;
    },
  };
}
