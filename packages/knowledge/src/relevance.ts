import type { Moment } from "@eti/ml";
import type { Problem } from "./types";

/**
 * What matters most to the congregation in each moment. The advice queue multiplies a
 * problem's score by this, so the same problem ranks differently while someone is speaking
 * and while the band is playing (docs/answers.md 12). Every number is provisional and is
 * meant to be tuned in the field; the shape of the table is what Daniel decided:
 *
 *  - Speaking: the voice is clear, loud enough and not harsh.
 *  - Worship, praise and choir: the lead voice or choir first, then band balance, then tone.
 *  - Prayer: the voice, then hiss and hum.
 */

export type Concern = "voice" | "choir" | "balance" | "tone" | "low-end" | "noise" | "level" | "dynamics" | "system" | "other";

const VOICE_IDS: ReadonlySet<string> = new Set([
  "pastor-speech-unclear",
  "pastor-level-swings",
  "lead-vocal-buried",
  "lead-vocal-too-loud",
  "voice-distorting",
  "plosives",
  "sibilance",
  "backing-overpowering-lead",
  "too-much-echo-for-speech",
  "crowd-noise-covering-speech",
  "speech-level-swinging",
]);
const NOISE_IDS: ReadonlySet<string> = new Set(["hiss", "hum-or-buzz", "open-mics-adding-noise", "too-bright-hissy"]);
/** Tone problems that are really about whether a voice is clear or harsh. */
const VOICE_TONE_IDS: ReadonlySet<string> = new Set(["harsh-upper-mids", "dull-lacking-air", "nasal-vocal", "lowmid-buildup", "boxy-mids"]);

export function concernOf(problem: Pick<Problem, "id" | "family">): Concern {
  if (problem.id === "choir-unclear") return "choir";
  if (NOISE_IDS.has(problem.id)) return "noise";
  if (VOICE_IDS.has(problem.id)) return "voice";
  switch (problem.family) {
    case "level":
      return "level";
    case "balance":
      return "balance";
    case "tone":
      return "tone";
    case "low-end":
      return "low-end";
    case "dynamics":
      return "dynamics";
    case "system":
      return "system";
    case "voices":
      return "voice";
    case "room":
      return "noise";
    default:
      return "other";
  }
}

type Row = Partial<Record<Concern, number>>;

const MUSIC_LEAD: Row = { voice: 1.5, choir: 1.1, balance: 1.25, tone: 1, "low-end": 1, level: 1.1, dynamics: 0.9, noise: 0.7, system: 1 };

const TABLE: Record<Moment, Row> = {
  speaking: { voice: 1.5, level: 1.2, dynamics: 1.2, tone: 1.1, noise: 1, "low-end": 0.9, system: 1, choir: 0.6, balance: 0.6 },
  prayer: { voice: 1.5, noise: 1.3, level: 1, dynamics: 1, tone: 0.8, "low-end": 0.7, system: 1, choir: 0.6, balance: 0.5 },
  worship: MUSIC_LEAD,
  praise: MUSIC_LEAD,
  choir: { choir: 1.5, voice: 1.3, balance: 1.15, tone: 1, "low-end": 1, level: 1.1, dynamics: 0.9, noise: 0.7, system: 1 },
  "solo-keys": { balance: 1.2, voice: 1.2, tone: 1.1, level: 1, "low-end": 0.9, dynamics: 0.9, noise: 0.9, system: 1, choir: 0.8 },
  offering: { noise: 1.1, level: 1, tone: 1, balance: 1, voice: 1, "low-end": 1, dynamics: 0.9, system: 1, choir: 0.8 },
  "silence-crowd": { noise: 1, level: 1, system: 1 },
};

/** Tone problems that name the voice count as voice problems in Speaking and Prayer. */
const VOICE_FIRST_MOMENTS: ReadonlySet<Moment> = new Set(["speaking", "prayer"]);

/** How much this problem matters to the congregation right now. Around 1 is neutral; 0.5 to 1.5 is the range used. */
export function relevance(problem: Pick<Problem, "id" | "family">, moment: Moment | null): number {
  if (moment === null) return 1;
  const concern = VOICE_TONE_IDS.has(problem.id) && VOICE_FIRST_MOMENTS.has(moment) ? "voice" : concernOf(problem);
  return TABLE[moment][concern] ?? 1;
}

/**
 * The fixed order above every score: feedback, then the system distorting, then ear safety.
 * A higher tier always wins; the moment only decides between problems in the same tier.
 */
export function priorityTier(problem: Pick<Problem, "id" | "family">): number {
  if (problem.family === "feedback") return 3;
  if (problem.id === "clipping-distortion" || problem.id === "voice-distorting") return 2;
  if (problem.id === "ear-exposure-high") return 1;
  return 0;
}
