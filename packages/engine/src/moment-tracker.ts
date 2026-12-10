import { MOMENTS, type Moment, type MomentScores } from "@eti/ml";

/**
 * Layer 3, the state tracker. The recogniser gives a noisy view every half second; this
 * turns it into one steady answer to "what is happening in the service right now".
 *
 * Timing promises (docs/plan.md, Phase 3):
 *  - a first guess as soon as there is any evidence, about one second in,
 *  - confirmed once the same moment has led for a short hold, inside three seconds,
 *  - after that a single drum fill, a cough or a short spoken line cannot flip it: a
 *    challenger has to lead clearly for several seconds.
 */

export type MomentStatus = "listening" | "guess" | "confirmed" | "manual";

export interface MomentState {
  /** The moment to act on, or null until the first guess. */
  moment: Moment | null;
  status: MomentStatus;
  /** Smoothed shares, adding up to 1. */
  shares: MomentScores;
  /** Seconds the current moment has held. */
  heldSeconds: number;
  /** What the tracker thinks while a person has taken over. Null when not overridden. */
  automatic: Moment | null;
}

export interface MomentTrackerOptions {
  /** Smoothing time in seconds. Default 2. */
  smoothingSeconds?: number;
  /** Seconds the leader must hold before the first guess becomes confirmed. Default 1.4. */
  confirmHoldSeconds?: number;
  /** Seconds a challenger must lead clearly before it takes over. Default 8. */
  switchHoldSeconds?: number;
  /** Same, when the room has gone quiet, which is quick to see and easy to be sure of. Default 4. */
  quietHoldSeconds?: number;
  /** The challenger must beat the current moment by this factor. Default 1.3. */
  switchMargin?: number;
}

export interface MomentTracker {
  /** Feed one recogniser result: the time of the end of its audio, in seconds, and its shares. */
  update(timeSeconds: number, shares: MomentScores): MomentState;
  /** A person picked a moment. It stays until they hand back to automatic. */
  setManual(moment: Moment, timeSeconds: number): MomentState;
  clearManual(timeSeconds: number): MomentState;
  state(): MomentState;
  reset(): void;
}

function emptyShares(): MomentScores {
  const out = {} as MomentScores;
  for (const m of MOMENTS) out[m] = 1 / MOMENTS.length;
  return out;
}

export function createMomentTracker(options: MomentTrackerOptions = {}): MomentTracker {
  const smoothing = options.smoothingSeconds ?? 2;
  const confirmHold = options.confirmHoldSeconds ?? 1.4;
  const switchHold = options.switchHoldSeconds ?? 8;
  const quietHold = options.quietHoldSeconds ?? 4;
  const margin = options.switchMargin ?? 1.3;

  let smooth = emptyShares();
  let lastTime: number | null = null;
  let current: Moment | null = null;
  let confirmed = false;
  let heldSince = 0;
  let challenger: Moment | null = null;
  let challengerSince = 0;
  let manual: Moment | null = null;
  let manualSince = 0;
  let now = 0;

  function leader(): { moment: Moment; share: number } {
    let best: Moment = "silence-crowd";
    let share = -1;
    for (const m of MOMENTS) {
      if (smooth[m] > share) {
        share = smooth[m];
        best = m;
      }
    }
    return { moment: best, share };
  }

  function snapshot(): MomentState {
    const shown = manual ?? current;
    return {
      moment: shown,
      status: manual !== null ? "manual" : current === null ? "listening" : confirmed ? "confirmed" : "guess",
      shares: { ...smooth },
      heldSeconds: shown === null ? 0 : Math.max(0, now - (manual !== null ? manualSince : heldSince)),
      automatic: manual !== null ? current : null,
    };
  }

  function take(m: Moment, at: number, isConfirmed: boolean): void {
    current = m;
    confirmed = isConfirmed;
    heldSince = at;
    challenger = null;
  }

  return {
    update(timeSeconds, shares) {
      const dt = lastTime === null ? Infinity : Math.max(0, timeSeconds - lastTime);
      const alpha = Number.isFinite(dt) ? 1 - Math.exp(-dt / smoothing) : 1;
      for (const m of MOMENTS) smooth[m] += alpha * (shares[m] - smooth[m]);
      lastTime = timeSeconds;
      now = timeSeconds;

      const { moment: top, share: topShare } = leader();

      if (current === null) {
        // The first guess goes out on the first result; it is not a promise yet.
        take(top, timeSeconds, false);
        return snapshot();
      }

      if (top === current) {
        challenger = null;
        if (!confirmed && timeSeconds - heldSince >= confirmHold) confirmed = true;
      } else if (!confirmed) {
        // Still in the first seconds: change the guess freely until it has held long enough.
        take(top, timeSeconds, false);
      } else if (topShare >= smooth[current] * margin) {
        if (challenger !== top) {
          challenger = top;
          challengerSince = timeSeconds;
        } else {
          const need = top === "silence-crowd" ? quietHold : switchHold;
          if (timeSeconds - challengerSince >= need) {
            take(top, challengerSince, true);
          }
        }
      } else {
        // The challenger slipped back under the margin, so its clock starts again.
        challenger = null;
      }
      return snapshot();
    },
    setManual(moment, timeSeconds) {
      manual = moment;
      now = timeSeconds;
      manualSince = timeSeconds;
      return snapshot();
    },
    clearManual(timeSeconds) {
      manual = null;
      now = timeSeconds;
      return snapshot();
    },
    state: snapshot,
    reset() {
      smooth = emptyShares();
      lastTime = null;
      current = null;
      confirmed = false;
      heldSince = 0;
      challenger = null;
      challengerSince = 0;
      manual = null;
      manualSince = 0;
      now = 0;
    },
  };
}
