/**
 * Developer mode keeps tools that ordinary users should never see, such as the session
 * recorder. It is off by default and is switched on by tapping the version number in
 * About seven times, the same gesture Android uses, so it cannot be hit by accident.
 */

const KEY = "eti.developerMode";
export const TAPS_REQUIRED = 7;
/** Taps further apart than this start the count again. */
export const TAP_WINDOW_MS = 2000;

export function readDeveloperMode(storage: Pick<Storage, "getItem">): boolean {
  try {
    return storage.getItem(KEY) === "on";
  } catch {
    // Storage can be blocked (private mode); treat that as off.
    return false;
  }
}

export function writeDeveloperMode(storage: Pick<Storage, "setItem" | "removeItem">, on: boolean): void {
  try {
    if (on) storage.setItem(KEY, "on");
    else storage.removeItem(KEY);
  } catch {
    // Nothing useful to do; the switch just will not persist.
  }
}

export interface TapCounter {
  /** Register a tap at time `now` (ms). Returns the taps still needed, 0 when reached. */
  tap(now: number): number;
  reset(): void;
}

export function createTapCounter(required = TAPS_REQUIRED, windowMs = TAP_WINDOW_MS): TapCounter {
  let count = 0;
  let last = Number.NEGATIVE_INFINITY;
  return {
    tap(now) {
      count = now - last > windowMs ? 1 : count + 1;
      last = now;
      if (count >= required) {
        count = 0;
        return 0;
      }
      return required - count;
    },
    reset() {
      count = 0;
      last = Number.NEGATIVE_INFINITY;
    },
  };
}

/** What to show after a tap: nothing for the first few, then a countdown. */
export function tapHint(remaining: number, required = TAPS_REQUIRED): string {
  if (remaining === 0) return "Developer mode is on.";
  if (remaining <= required - 3) return remaining === 1 ? "1 more tap" : `${remaining} more taps`;
  return "";
}
