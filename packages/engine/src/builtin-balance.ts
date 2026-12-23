import type { Moment } from "@eti/ml";
import type { BalanceReading } from "./balance";
import { BALANCE_TARGETS, balanceReference, type BalanceGroup, type BalanceRange } from "./targets";

/**
 * Balance with nothing taught: the light splitter reads how loud each of six parts is in the room, and
 * this judges those levels against where each part should sit for the moment. It needs no line check,
 * so it works the first time Etí is opened, for any band.
 *
 * With a voice singing, every part is read against the voice, as with taught balance. With no voice (an
 * instrumental, keys alone, an orchestra) each part is read against the rest of the band, so one part
 * covering everything is still caught and nothing is judged against a voice that is not there.
 */

export const SPLIT_PARTS = ["voice", "keys", "guitar", "drums", "bass", "other"] as const;
export type SplitPart = (typeof SPLIT_PARTS)[number];

export interface PartLevel {
  /** Level in the room in dB, on a scale shared by the parts of one reading (only differences matter). */
  db: number;
  /** The part is playing: the splitter hears it well above the floor. */
  playing: boolean;
  /** 0 to 1: how sure the splitter is of this part's level. */
  confidence: number;
}

export type PartLevels = Partial<Record<SplitPart, PartLevel>>;

/** Each split part as the balance group whose targets it takes. */
export const PART_GROUP: Readonly<Record<SplitPart, BalanceGroup>> = {
  voice: "main-voice",
  keys: "keys",
  guitar: "guitar",
  drums: "kit",
  bass: "bass",
  other: "horns",
};

/**
 * Where a part sits against the rest of the band when nobody is singing. A part may lead (up to 4 dB over
 * everything else together) but should not swamp it, and should not drop out of hearing (more than 14 dB
 * under the rest). Published studio mixes put the louder groups within about 3 dB of each other and bass
 * about 3 dB under the rest (Ward et al. 2017, 62 pop and rock songs); a live room allows more spread.
 * Provisional, for tuning by ear on real services like every target here.
 */
export const NO_VOICE_RANGE: BalanceRange = { low: -14, high: 4 };
const NO_VOICE_BY_MOMENT: Partial<Record<Moment, Partial<Record<SplitPart, BalanceRange>>>> = {
  // Keys alone or leading: keys may sit well over the rest; the kit stays out of its way.
  "solo-keys": { keys: { low: -2, high: 14 }, drums: { low: -40, high: -4 } },
  prayer: { drums: { low: -40, high: -8 } },
};

/** Least confidence for a part's call to count. */
export const PART_CONFIDENCE_MIN = 0.6;

function power(db: number): number {
  return Math.pow(10, db / 10);
}

function restOfBand(levels: PartLevels, part: SplitPart): number | null {
  let p = 0;
  for (const q of SPLIT_PARTS) {
    if (q === part || q === "voice") continue;
    const l = levels[q];
    if (l?.playing) p += power(l.db);
  }
  return p > 0 ? 10 * Math.log10(p) : null;
}

function offBy(value: number, range: BalanceRange): number {
  return value > range.high ? value - range.high : value < range.low ? value - range.low : 0;
}

/** Judge one reading of the six parts for the moment. Null when nothing can be judged. */
export function judgeBuiltIn(levels: PartLevels, moment: Moment | null): BalanceReading | null {
  if (moment === "silence-crowd") return null;
  const voice = levels.voice;
  const withVoice = voice?.playing === true;
  // Speaking's rule is the band far under the voice, which means nothing without the voice.
  if (moment === "speaking" && !withVoice) return null;
  const relativeDb: Partial<Record<BalanceGroup, number>> = {};
  const offDb: Partial<Record<BalanceGroup, number | null>> = {};
  let dominant: { group: BalanceGroup; overDb: number } | null = null;
  const confidences: number[] = [];
  const targets = moment ? BALANCE_TARGETS[moment] : BALANCE_TARGETS.worship;
  // In a choir moment the voice part is the choir, so it is judged as the reference there.
  const reference: BalanceGroup = withVoice ? balanceReference(moment) : "main-voice";
  for (const part of SPLIT_PARTS) {
    const l = levels[part];
    if (!l?.playing || part === "voice") continue;
    const group = PART_GROUP[part];
    let rel: number | null;
    let range: BalanceRange | undefined;
    if (withVoice) {
      rel = l.db - (voice as PartLevel).db;
      range = targets[group];
    } else {
      rel = (() => {
        const rest = restOfBand(levels, part);
        return rest === null ? null : l.db - rest;
      })();
      range = (moment ? NO_VOICE_BY_MOMENT[moment]?.[part] : undefined) ?? NO_VOICE_RANGE;
    }
    if (rel === null) continue;
    relativeDb[group] = rel;
    const trusted = l.confidence >= PART_CONFIDENCE_MIN && (!withVoice || (voice as PartLevel).confidence >= PART_CONFIDENCE_MIN);
    offDb[group] = range && trusted ? offBy(rel, range) : null;
    confidences.push(withVoice ? Math.min(l.confidence, (voice as PartLevel).confidence) : l.confidence);
    const over = offDb[group];
    if (over !== null && over !== undefined && over > 0 && (dominant === null || over > dominant.overDb)) dominant = { group, overDb: over };
  }
  if (confidences.length === 0) return null;
  if (withVoice) relativeDb[reference] = 0;
  // Each part carries its own trust in offDb; the reading as a whole is worth showing if any part is sure.
  const confidence = Math.max(...confidences);
  return { reference, relativeDb, offDb, dominant, confidence, trusted: confidence >= PART_CONFIDENCE_MIN };
}
