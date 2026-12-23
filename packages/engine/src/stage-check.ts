/**
 * The stage check, in rehearsal: how much of what the room hears comes straight off the stage, where the
 * main fader cannot reach.
 *
 * One live 3 dB move cannot answer this: on the church simulator a song moves 3 to 4 dB by itself within
 * a few seconds, as much as the move (training/scripts/move_check.py, 23 Dec 2026). So the volunteer pulls
 * the main right down for about 3 s, three times, while the band plays. With the PA silent the room hears
 * only the stage, the crowd and the room's own noise, so the fall gives the PA's share directly:
 *   p = 1 - 10^(-fall/10).
 * Each mute is read against the level on both sides of it, so a song getting louder or softer through the
 * mute cancels out, and the middle of the three is kept, so one bar of the song changing does not decide it.
 */

import { PA_SHARE, STAGE_SHARE } from "./measure-move";

/** Seconds each side of a mute read as the level with the PA on. */
export const STAGE_CHECK_REFERENCE_SECONDS = 3;
/** The quietest stretch of this length within a mute's window is read as the PA off. */
export const STAGE_CHECK_QUIET_SECONDS = 2;
/** How long after "pull it down" the quiet stretch is looked for: the fader takes a moment each way. */
export const STAGE_CHECK_SEARCH_SECONDS = 5;

export interface StageCheckResult {
  /** The room's fall in each mute, dB. */
  fallsDb: number[];
  /** The PA's share of the room's sound, 0 to 1, from the middle fall. */
  paShare: number;
  verdict: "pa" | "mixed" | "stage" | "unclear";
}

function median(values: number[]): number {
  const s = values.slice().sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? (s[m] as number) : ((s[m - 1] as number) + (s[m] as number)) / 2;
}

/**
 * Reads one mute from levels (dB, any scale) taken every `dt` seconds, with the prompt to pull the main down
 * at `prompt` seconds from the first level. Null when the levels do not cover the mute and both sides of it.
 */
export function muteFall(levelsDb: readonly number[], dt: number, prompt: number): number | null {
  const at = Math.round(prompt / dt);
  const ref = Math.round(STAGE_CHECK_REFERENCE_SECONDS / dt);
  const quiet = Math.round(STAGE_CHECK_QUIET_SECONDS / dt);
  const search = Math.round(STAGE_CHECK_SEARCH_SECONDS / dt);
  if (at - ref < 0 || at + search + ref > levelsDb.length) return null;
  // The quietest stretch after the prompt is when the fader was down, however quickly the volunteer moved.
  let best = Infinity;
  let bestAt = at;
  for (let i = at; i + quiet <= at + search; i++) {
    const m = median(levelsDb.slice(i, i + quiet) as number[]);
    if (m < best) {
      best = m;
      bestAt = i;
    }
  }
  // Both sides: before the prompt, and after the fader is back up (half a second after the quiet stretch).
  const after = bestAt + quiet + Math.round(0.5 / dt);
  if (after + ref > levelsDb.length) return null;
  // The two sides are averaged, each by its own median: a song rising through the mute then sits at the
  // same level in the reference as at the middle of the mute.
  const reference = (median(levelsDb.slice(at - ref, at) as number[]) + median(levelsDb.slice(after, after + ref) as number[])) / 2;
  return reference - best;
}

/** Reads the whole check from the falls of its mutes. Fewer than three readable mutes is unclear. */
export function judgeStageCheck(fallsDb: readonly number[]): StageCheckResult {
  const falls = fallsDb.filter((f) => Number.isFinite(f));
  if (falls.length < 3) return { fallsDb: falls, paShare: NaN, verdict: "unclear" };
  const fall = median(falls);
  const paShare = Math.min(1, Math.max(0, 1 - Math.pow(10, -fall / 10)));
  const verdict = paShare >= PA_SHARE ? "pa" : paShare <= STAGE_SHARE ? "stage" : "mixed";
  return { fallsDb: falls, paShare, verdict };
}
