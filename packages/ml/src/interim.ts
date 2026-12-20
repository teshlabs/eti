import { classIndices, groupScore } from "./classes";
import type { RhythmFeatures } from "./rhythm";

/**
 * Interim heads. Until small heads are trained on consented church recordings, the service
 * moment and the instruments in the room are read from YAMNet's class scores together with
 * the rhythm cues. These are rules written from how a service sounds, not learned, so every
 * threshold here is provisional and the output says so. When the trained heads are ready
 * (training/), they replace this file and keep the same outputs.
 */

// No Offering moment: in Nigerian churches the offering is talk and prayer, then a praise or worship medley while people
// give, which the other moments already cover (Daniel, 20 Dec 2026). Saved services are mapped on read (legacy-moments.ts).
export const MOMENTS = ["speaking", "prayer", "praise", "worship", "choir", "solo-keys", "silence-crowd"] as const;
export type Moment = (typeof MOMENTS)[number];

export const MOMENT_WORDS: Record<Moment, string> = {
  speaking: "Speaking",
  prayer: "Prayer",
  praise: "Praise",
  worship: "Worship",
  choir: "Choir",
  "solo-keys": "Solo with keys",
  "silence-crowd": "Quiet or crowd",
};

export const INSTRUMENTS = ["speech", "singing", "choir", "keys", "piano", "organ", "kit", "perc", "bass", "guitar", "violin", "horns", "talking"] as const;
export type Instrument = (typeof INSTRUMENTS)[number];

const GROUPS: Record<Exclude<Instrument, "talking">, readonly string[]> = {
  speech: ["Speech", "Conversation", "Narration, monologue"],
  singing: ["Singing", "Vocal music", "A capella", "Choir"],
  choir: ["Choir"],
  keys: ["Keyboard (musical)", "Electric piano", "Synthesizer"],
  piano: ["Piano"],
  organ: ["Organ", "Electronic organ", "Hammond organ"],
  kit: ["Drum kit", "Snare drum", "Bass drum", "Hi-hat", "Cymbal", "Drum"],
  perc: ["Percussion", "Tabla", "Maraca", "Tambourine"],
  bass: ["Bass guitar"],
  guitar: ["Guitar", "Electric guitar", "Acoustic guitar"],
  violin: ["Violin, fiddle", "Bowed string instrument", "String section"],
  horns: ["Brass instrument", "Trumpet", "Trombone", "Saxophone", "French horn"],
};
const INDICES = Object.fromEntries(Object.entries(GROUPS).map(([k, v]) => [k, classIndices(v)])) as Record<Exclude<Instrument, "talking">, number[]>;

const MUSIC = classIndices(["Music", "Musical instrument", "Gospel music", "Christian music", "Music of Africa", "Afrobeat"]);
const CROWD = classIndices(["Crowd", "Hubbub, speech noise, speech babble", "Chatter", "Applause", "Cheering"]);
const WHISPER = classIndices(["Whispering"]);
const SILENCE = classIndices(["Silence"]);
const ACAPELLA = classIndices(["A capella"]);

/** A score from this level up counts as "there". YAMNet is cautious about instruments inside a mix, so the bar is low. */
const PRESENT_AT = 0.2;

export interface InstrumentReading {
  id: Instrument;
  /** Highest class score in the group, 0 to 1. */
  score: number;
  /** True or false, or null when the instrument cannot be recognised yet. */
  present: boolean | null;
}

/** Presence of each instrument from one frame of class scores. */
export function readInstruments(scores: Float32Array): InstrumentReading[] {
  return INSTRUMENTS.map((id) => {
    // Nothing in YAMNet's 521 classes is a talking drum; it only hears "Drum" or "Percussion". Say so rather than guess.
    if (id === "talking") return { id, score: 0, present: null };
    const score = groupScore(scores, INDICES[id]);
    return { id, score, present: score >= PRESENT_AT };
  });
}

export type MomentScores = Record<Moment, number>;

const ramp = (x: number, lo: number, hi: number): number => Math.max(0, Math.min(1, (x - lo) / (hi - lo)));

/** Mean log-mel energy below which the room is quiet enough to call silent. */
const QUIET_ENERGY = -3.5;

/**
 * How much this frame looks like each moment, as shares that add up to 1. One frame is a
 * noisy view: the state tracker in the engine smooths these over seconds before anyone sees a word.
 */
/**
 * `drive`, from packages/ml/src/drive.ts, is how driving the music has sounded over the last seconds, 0 to 1.
 * When given it decides fast against slow, praise against worship; without it the older tempo rule does.
 */
export function scoreMoments(scores: Float32Array, rhythm: RhythmFeatures, drive?: number): MomentScores {
  const speech = groupScore(scores, INDICES.speech);
  const singing = groupScore(scores, INDICES.singing);
  const choir = groupScore(scores, INDICES.choir);
  const keys = Math.max(groupScore(scores, INDICES.keys), groupScore(scores, INDICES.piano), groupScore(scores, INDICES.organ));
  const drums = Math.max(groupScore(scores, INDICES.kit), groupScore(scores, INDICES.perc) * 0.7);
  const music = Math.max(groupScore(scores, MUSIC), singing, keys, drums, groupScore(scores, INDICES.guitar), groupScore(scores, INDICES.bass));
  const crowd = groupScore(scores, CROWD);
  const whisper = groupScore(scores, WHISPER);
  const silence = groupScore(scores, SILENCE);

  const quiet = ramp(QUIET_ENERGY - rhythm.energy, -0.5, 1);
  const speechOnly = ramp(speech, 0.25, 0.6) * (1 - ramp(Math.max(music, singing), 0.3, 0.6));
  const musical = ramp(Math.max(music, singing), 0.25, 0.6);
  // Fast means the band is driving a quick pulse. A clear tempo decides it when there is one; drums alone do
  // not, because many worship songs keep the kit playing at 70 BPM (worship heard as praise, Daniel,
  // 19 Dec 2026). Without a clear tempo, dense low strikes or a strong kit stand in, less firmly.
  const tempoClear = rhythm.tempoBpm !== null && rhythm.tempoStrength >= 0.25;
  const fast =
    drive !== undefined
      ? drive
      : tempoClear
        ? Math.max(ramp(rhythm.tempoBpm ?? 0, 95, 115), ramp(rhythm.lowOnsetsPerSecond, 1.8, 2.8))
        : Math.max(ramp(rhythm.lowOnsetsPerSecond, 1.2, 2.2), ramp(drums, 0.25, 0.5) * 0.6);
  const slow = 1 - fast;
  // A choir: the choir class, the a cappella class, or many sung voices with no band under them. Through
  // a phone speaker the choir class is weak, so voices with no band count too (a choir alone was heard
  // as praise, Daniel, 19 Dec 2026). A pulse lowers it only a little: choirs sing quick songs too.
  const band = Math.max(keys, drums, groupScore(scores, INDICES.guitar), groupScore(scores, INDICES.bass));
  const choirEvidence = Math.max(ramp(choir, 0.3, 0.6), ramp(groupScore(scores, ACAPELLA), 0.2, 0.5), 0.8 * ramp(singing, 0.3, 0.6) * (1 - ramp(band, 0.15, 0.4)));

  const raw: MomentScores = {
    "silence-crowd": Math.max(quiet, ramp(silence, 0.3, 0.7), ramp(crowd, 0.3, 0.6) * (1 - speechOnly) * (1 - musical)),
    speaking: speechOnly * (1 - ramp(whisper, 0.2, 0.5)) * (1 - ramp(keys, 0.2, 0.45)) * (0.6 + 0.4 * ramp(rhythm.speechModulation, 0.2, 0.5)),
    // Prayer: speech with a soft chord under it, or hushed, or many voices murmuring together.
    // Prayer in many churches is loud: many people praying aloud together over keys or music. YAMNet hears that as
    // speech plus a crowd over music, so it counts as prayer, not as the room being noisy. Provisional (docs/answers.md 6).
    prayer: ramp(speech, 0.2, 0.5) * Math.max(ramp(keys, 0.2, 0.45) * (1 - ramp(singing, 0.3, 0.6)), ramp(whisper, 0.2, 0.5), ramp(crowd, 0.3, 0.6) * 0.8, ramp(crowd, 0.25, 0.5) * ramp(Math.max(keys, music), 0.2, 0.45) * (1 - ramp(singing, 0.5, 0.8))) * 0.9,
    praise: musical * fast * (1 - choirEvidence * 0.6),
    worship: musical * slow * Math.max(ramp(singing, 0.2, 0.5), 0.35) * (1 - choirEvidence * 0.6) * (1 - ramp(keys, 0.5, 0.8) * (1 - ramp(singing, 0.2, 0.4)) * 0.5),
    choir: choirEvidence * (1 - fast * 0.4) * Math.max(musical, ramp(singing, 0.3, 0.6)),
    "solo-keys": ramp(keys, 0.35, 0.65) * ramp(singing, 0.15, 0.4) * (1 - ramp(singing, 0.6, 0.8)) * (1 - fast) * (1 - choirEvidence),
  };
  // A floor so no moment is ever certain from one frame, then shares.
  let total = 0;
  for (const m of MOMENTS) {
    raw[m] = Math.max(raw[m], 0) + 0.02;
    total += raw[m];
  }
  for (const m of MOMENTS) raw[m] /= total;
  return raw;
}

export function topMoment(scores: MomentScores): { moment: Moment; share: number } {
  let best: Moment = "silence-crowd";
  let share = -1;
  for (const m of MOMENTS) {
    if (scores[m] > share) {
      share = scores[m];
      best = m;
    }
  }
  return { moment: best, share };
}
