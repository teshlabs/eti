import type { Moment } from "@eti/ml";

/**
 * What "loud enough" means depends on what is happening: a sermon needs the words
 * clear at a speaking level, praise is allowed to be big. These ranges are provisional,
 * taken from common practice for live worship rooms, and are on Daniel's list to confirm
 * (docs/questions.md). A hearing-safety ceiling applies in every moment.
 */

export interface LoudnessRange {
  /** dB(A) below which the room is too quiet for this moment. */
  low: number;
  /** dB(A) above which the room is too loud for this moment. */
  high: number;
}

export const MOMENT_LOUDNESS: Readonly<Record<Moment, LoudnessRange>> = {
  sermon: { low: 70, high: 82 },
  prayer: { low: 60, high: 78 },
  announcements: { low: 70, high: 82 },
  worship: { low: 78, high: 90 },
  praise: { low: 82, high: 94 },
  choir: { low: 74, high: 88 },
  "solo-keys": { low: 70, high: 84 },
  offering: { low: 68, high: 84 },
  // No target: nothing is meant to be happening, so there is nothing to be too quiet for.
  "silence-crowd": { low: 0, high: 94 },
};

/** Above this the room is too loud whatever is happening. 95 dB(A) is where a few hours becomes a risk to hearing. */
export const SAFETY_CEILING_DB = 95;

export type MomentLoudness = "too-quiet" | "just-right" | "too-loud";

export function loudnessForMoment(moment: Moment | null, splA: number): MomentLoudness {
  if (!Number.isFinite(splA)) return "just-right";
  if (splA >= SAFETY_CEILING_DB) return "too-loud";
  if (moment === null) return "just-right";
  const range = MOMENT_LOUDNESS[moment];
  return splA < range.low ? "too-quiet" : splA > range.high ? "too-loud" : "just-right";
}
