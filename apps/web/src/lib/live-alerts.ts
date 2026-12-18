import type { AlertEvent } from "./alerts";

/** What Live shows right now, reduced to the few things that may call for an alert. */
export interface LiveAlertState {
  /** The room is ringing and the feedback card has taken the screen. */
  feedback: boolean;
  ringHz: number | null;
  /** The notice at the top of Live, if any. */
  notice: string | null;
  /** A fix made it worse and Etí is asking to put it back. */
  worse: boolean;
  /** The problem of the first card waiting to be done, so a new tip can be noticed. */
  topTip: string | null;
}

export const QUIET_LIVE: LiveAlertState = { feedback: false, ringHz: null, notice: null, worse: false, topTip: null };

const hz = (value: number): string => (value >= 1000 ? `${(value / 1000).toFixed(1)} kHz` : `${Math.round(value)} Hz`);

/**
 * The alerts a change on Live calls for. Only a change counts: a state that stays the same never
 * alerts twice, and the repeat waits in alerts.ts stop a state that flickers from buzzing on and on.
 */
export function liveAlerts(before: LiveAlertState, now: LiveAlertState): AlertEvent[] {
  const out: AlertEvent[] = [];
  if (now.feedback && !before.feedback) {
    out.push({
      kind: "feedback",
      level: "urgent",
      title: "Feedback is ringing",
      body: now.ringHz !== null ? `Around ${hz(now.ringHz)}. Open Etí to see which fader to bring down.` : "Open Etí to see which fader to bring down.",
    });
  }
  if (now.notice !== before.notice) {
    if (now.notice === "restart-failed") {
      out.push({ kind: "stopped", level: "urgent", title: "Etí stopped listening", body: "It could not start again by itself. Open Etí to start it." });
    } else if (now.notice === "mic-off") {
      out.push({ kind: "stopped", level: "urgent", title: "Etí lost the microphone", body: "Open Etí to give the microphone back." });
    } else if (now.notice === "silent") {
      out.push({ kind: "silent", level: "urgent", title: "Etí cannot hear the room", body: "The microphone is hearing nothing. Check the phone is not covered." });
    }
  }
  if (now.worse && !before.worse) {
    out.push({ kind: "worse", level: "attention", title: "That change made it worse", body: "Open Etí to put it back." });
  }
  // A new tip is worth a nudge; one that only went away is not. Feedback covers its own tip.
  if (now.topTip !== null && now.topTip !== before.topTip && !now.feedback) {
    out.push({ kind: "tip", level: "nudge", title: "A new suggestion", body: "Open Etí to see it." });
  }
  return out;
}
