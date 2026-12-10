/**
 * Keeps the listening alive. The measuring code posts a frame about ten times a second; when they
 * stop (a worker died, the audio context was suspended by the system, an error was thrown), the
 * watchdog calls `restart` straight away, so the volunteer sees a short pause and not a frozen
 * screen. The plan allows two seconds from the stall to listening again; the stall is noticed
 * inside one second and the restart is a single call, so what is left is the phone's own time to
 * reopen the microphone, which is timed on a real phone.
 *
 * Time is passed in, so tests can run a whole outage without waiting.
 */

export interface WatchdogOptions {
  /** Seconds with no frame before the engine counts as stalled. Default 1. */
  stallSeconds?: number;
  /** Restart attempts in a row before giving up and asking the person. Default 3. */
  maxAttempts?: number;
  /** Seconds to wait before trying again after a failed restart. Default 1. */
  retrySeconds?: number;
}

export type WatchdogState = "running" | "restarting" | "gave-up";

export interface Watchdog {
  /** A frame arrived. */
  beat(nowSeconds: number): void;
  /** Call a few times a second. Starts a restart when the frames have stopped. */
  check(nowSeconds: number): void;
  /** The restart finished and listening is back. */
  restarted(nowSeconds: number): void;
  /** The restart failed. */
  failed(nowSeconds: number): void;
  state(): WatchdogState;
  /** Total restarts that succeeded. */
  count(): number;
  /** Seconds from the last frame to the end of the last successful restart, or null if none. */
  lastOutageSeconds(): number | null;
  /** Start again after the person asked for a retry. */
  reset(nowSeconds: number): void;
}

export function createWatchdog(restart: () => void, options: WatchdogOptions = {}): Watchdog {
  const stall = options.stallSeconds ?? 1;
  const maxAttempts = options.maxAttempts ?? 3;
  const retry = options.retrySeconds ?? 1;
  let state: WatchdogState = "running";
  let lastBeat: number | null = null;
  let attempts = 0;
  let restarts = 0;
  /** Set after a failed restart: the time to try again. Null while a restart is in progress or nothing is pending. */
  let retryAt: number | null = null;
  let outage: number | null = null;
  let stalledAt: number | null = null;

  return {
    beat(now) {
      lastBeat = now;
    },
    check(now) {
      if (state === "running") {
        if (lastBeat !== null && now - lastBeat >= stall) {
          state = "restarting";
          stalledAt = lastBeat;
          attempts = 1;
          restart();
        }
      } else if (state === "restarting" && retryAt !== null && now >= retryAt) {
        retryAt = null;
        attempts += 1;
        restart();
      }
    },
    restarted(now) {
      outage = stalledAt === null ? null : now - stalledAt;
      state = "running";
      restarts += 1;
      attempts = 0;
      retryAt = null;
      lastBeat = now;
      stalledAt = null;
    },
    failed(now) {
      if (attempts >= maxAttempts) {
        state = "gave-up";
        retryAt = null;
        return;
      }
      retryAt = now + retry;
    },
    state: () => state,
    count: () => restarts,
    lastOutageSeconds: () => outage,
    reset(now) {
      state = "running";
      attempts = 0;
      retryAt = null;
      lastBeat = now;
      stalledAt = null;
    },
  };
}
