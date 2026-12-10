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
  /** Speech that has run less than this long since the last music is the notices, not the sermon. Default 240. */
  announcementsMaxSeconds?: number;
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

const SPEECH_FAMILY: readonly Moment[] = ["sermon", "announcements"];
const isSpeech = (m: Moment | null): boolean => m !== null && SPEECH_FAMILY.includes(m);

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
  const noticesMax = options.announcementsMaxSeconds ?? 240;

  let smooth = emptyShares();
  let lastTime: number | null = null;
  let current: Moment | null = null;
  let confirmed = false;
  let heldSince = 0;
  let challenger: Moment | null = null;
  let challengerSince = 0;
  // When the present run of speech began, or null when the room is not on speech.
  let speechSince: number | null = null;
  let manual: Moment | null = null;
  let manualSince = 0;
  let now = 0;

  /** Sermon and notices sound the same; the only difference is how long the speaking has gone on. */
  function resolveSpeech(): Moment {
    const run = speechSince === null ? 0 : now - speechSince;
    return run < noticesMax ? "announcements" : "sermon";
  }

  function leader(): { moment: Moment; share: number } {
    // Fold the two speech labels into one share so the split between them cannot hide a speech-led room.
    const speech = smooth.sermon + smooth.announcements;
    let best: Moment = "silence-crowd";
    let share = -1;
    for (const m of MOMENTS) {
      if (m === "announcements") continue;
      const v = m === "sermon" ? speech : smooth[m];
      if (v > share) {
        share = v;
        best = m;
      }
    }
    return { moment: best === "sermon" ? resolveSpeech() : best, share };
  }

  function shareOf(m: Moment): number {
    return isSpeech(m) ? smooth.sermon + smooth.announcements : smooth[m];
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
      const topIsSpeech = isSpeech(top);
      if (topIsSpeech) {
        if (speechSince === null) speechSince = timeSeconds;
      } else if (current !== null && !isSpeech(current)) speechSince = null;

      if (current === null) {
        // The first guess goes out on the first result; it is not a promise yet.
        take(top, timeSeconds, false);
        return snapshot();
      }

      if (top === current || (isSpeech(top) && isSpeech(current))) {
        // Same family: the label follows the length of the run, with no dwell needed.
        current = top;
        challenger = null;
        if (!confirmed && timeSeconds - heldSince >= confirmHold) confirmed = true;
      } else if (!confirmed) {
        // Still in the first seconds: change the guess freely until it has held long enough.
        take(top, timeSeconds, false);
      } else if (topShare >= shareOf(current) * margin) {
        if (challenger !== top) {
          challenger = top;
          challengerSince = timeSeconds;
        } else {
          const need = top === "silence-crowd" ? quietHold : switchHold;
          if (timeSeconds - challengerSince >= need) {
            take(top, challengerSince, true);
            if (isSpeech(top)) speechSince = challengerSince;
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
      speechSince = null;
      manual = null;
      manualSince = 0;
      now = 0;
    },
  };
}
