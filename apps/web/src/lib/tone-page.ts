import { SOUNDCHECK_PASSES } from "@eti/dsp";
import { UPDATE_ORIGIN } from "./update-origin";

/**
 * The room tone page. A phone in the seats cannot be wired to the desk (no cable reaches), so the
 * tone plays from whatever is already at the desk, a laptop or a second phone, and this page is how
 * that device gets it: open the address, press Play. The tone is made in that browser by the same
 * code the listening phone uses, so nothing has to be sent between the two.
 */

/** Short enough to type on a laptop at the desk. Always the live site: inside the app, location is the app's own. */
export const TONE_PAGE_URL = `${UPDATE_ORIGIN}/tone`;
/** The same address as it is said or typed, without the scheme. */
export const TONE_PAGE_SHORT = TONE_PAGE_URL.replace(/^https:\/\//, "");

export interface ToneProgress {
  /** Which pass is sounding, 1 to 3, or null in the gaps and before the first. */
  pass: number | null;
  /** True while the speech test plays, after the passes. */
  speechTest: boolean;
  /** 0 to 1 across the whole file. */
  fraction: number;
  done: boolean;
}

/** Where the tone is, given how long it has been playing. Pure, so the page and its tests share it. */
export function toneProgress(
  seconds: number,
  layout: { leadSeconds: number; sweepSeconds: number; periodSeconds: number; totalSeconds: number; speechTestStartSeconds?: number | null },
): ToneProgress {
  const { leadSeconds, sweepSeconds, periodSeconds, totalSeconds } = layout;
  if (seconds >= totalSeconds) return { pass: null, speechTest: false, fraction: 1, done: true };
  const fraction = Math.max(0, seconds / totalSeconds);
  const speechTest = layout.speechTestStartSeconds != null && seconds >= layout.speechTestStartSeconds;
  const intoPasses = seconds - leadSeconds;
  if (intoPasses < 0) return { pass: null, speechTest, fraction, done: false };
  const index = Math.floor(intoPasses / periodSeconds);
  const inSweep = intoPasses - index * periodSeconds < sweepSeconds;
  return { pass: index < SOUNDCHECK_PASSES && inSweep ? index + 1 : null, speechTest, fraction, done: false };
}
