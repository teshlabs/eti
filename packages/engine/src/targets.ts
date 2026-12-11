import type { Moment } from "@eti/ml";

/**
 * What "loud enough" means depends on what is happening: speaking needs the words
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
  speaking: { low: 70, high: 82 },
  prayer: { low: 60, high: 78 },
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

/**
 * Where each part of the band should sit, in dB relative to the reference input, for each moment.
 * The reference is the main voice, except in a choir moment where it is the choir. Every number is
 * provisional, for tuning by ear on real services (docs/questions.md, Rework questions).
 *
 *  - In music the main voice sits on top of the band by a small margin: the band is between 10 dB
 *    under the voice and 1 dB under it.
 *  - In speaking the band is quiet or off: 18 dB under the voice or lower.
 *  - In choir the choir leads and the rest supports it.
 */
export type BalanceGroup = "main-voice" | "backing" | "choir" | "kit" | "talking" | "perc" | "keys" | "organ" | "bass" | "guitar" | "violin" | "horns";

/** The groups a template can be taught for, the reference first. */
export const BALANCE_GROUPS: readonly BalanceGroup[] = ["main-voice", "backing", "choir", "keys", "organ", "kit", "bass", "guitar", "violin", "horns", "perc", "talking"];

export interface BalanceRange {
  /** Under this, relative to the reference, the part is lost. */
  low: number;
  /** Over this, relative to the reference, the part covers it. */
  high: number;
}

const BAND_MUSIC: BalanceRange = { low: -10, high: -1 };

function music(over: Partial<Record<BalanceGroup, BalanceRange>> = {}): Partial<Record<BalanceGroup, BalanceRange>> {
  const base: Partial<Record<BalanceGroup, BalanceRange>> = {};
  for (const g of BALANCE_GROUPS) if (g !== "main-voice") base[g] = BAND_MUSIC;
  // Backing voices support the lead, so they sit a little closer under it than an instrument may.
  base.backing = { low: -9, high: -2 };
  base.choir = { low: -9, high: -1 };
  return { ...base, ...over };
}

export const BALANCE_TARGETS: Readonly<Record<Moment, Partial<Record<BalanceGroup, BalanceRange>>>> = {
  worship: music(),
  praise: music({ kit: { low: -9, high: 1 }, perc: { low: -10, high: 0 } }),
  offering: music(),
  prayer: music({ kit: { low: -40, high: -8 }, perc: { low: -40, high: -8 } }),
  "solo-keys": music({ keys: { low: -3, high: 6 }, organ: { low: -3, high: 6 }, kit: { low: -40, high: -6 }, backing: { low: -40, high: -6 } }),
  choir: music({ "main-voice": { low: -14, high: -2 }, choir: { low: 0, high: 0 }, keys: { low: -14, high: -3 }, organ: { low: -14, high: -3 } }),
  speaking: Object.fromEntries(BALANCE_GROUPS.filter((g) => g !== "main-voice").map((g) => [g, { low: -40, high: -18 }])) as Partial<Record<BalanceGroup, BalanceRange>>,
  "silence-crowd": {},
};

/** The input the others are measured against in a moment. */
export function balanceReference(moment: Moment | null): BalanceGroup {
  return moment === "choir" ? "choir" : "main-voice";
}
