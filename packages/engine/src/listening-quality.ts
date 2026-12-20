import type { AnalysisFrame } from "./pipeline";

/**
 * How well the phone can hear the room right now, worked out from what it actually hears, with the
 * reasons. Not a fixed figure: each thing that makes a measurement less exact takes its own share off,
 * in proportion to how much it is happening (Daniel, 20 Dec 2026: "the reason it shows a figure is that
 * it is confident this is what it is actually hearing").
 *
 * What lowers it, and why each is a fair measure:
 *  - Noise near the phone, such as a fan or a generator: what the room sounds like when nothing is playing
 *    (the program gate says so) comes close to the sound being mixed, so every reading carries the noise in
 *    it. Judged from the gap between the sound's median level over the last seconds and the median of the
 *    room with nothing playing over the last ten minutes. Music's own soft passages are not noise, so only
 *    stretches with nothing playing count, and nothing is judged until there have been some.
 *  - Muffled sound: a covered microphone or one in a pocket loses the top. Room sound heard by a phone keeps
 *    its 2 to 8 kHz band within about 30 dB of the 250 Hz to 1 kHz band (presence and air carry speech and
 *    cymbals); far below that, the top is being blocked, not just quiet.
 *  - Peaks on the microphone's ceiling: the share of the last second spent there (the listen guard).
 *  - Very quiet sound: close to the phone microphone's own hiss, readings wander.
 *  - Movement: the phone being carried or knocked, from the listen guard and the motion sensor.
 *  - The phone's own processing (noise suppression, automatic gain) left on: it reshapes level and tone.
 *
 * Every share is small for a small cause and reaches its largest only when the cause is plain, so an
 * ordinary room reads 100% and the figure moves only when something real happens.
 */

export type QualityReasonId = "noise-near" | "muffled" | "peaks" | "overload" | "too-quiet" | "moving" | "processing" | "silent" | "covered";

export interface QualityReason {
  id: QualityReasonId;
  /** The share it takes off, 0 to 1. */
  penalty: number;
  /** Plain words: what is happening and what to do. */
  words: string;
}

export interface ListeningQuality {
  /** 0 to 1. */
  score: number;
  /** Largest first; empty when nothing takes anything off. */
  reasons: QualityReason[];
}

export interface ListeningQualityInput {
  frame: AnalysisFrame;
  /** Whether music or speech is on (the program gate); the floor and the tone are judged only then. */
  programPresent: boolean | null;
  /** Spread of the phone's acceleration over the last second, m/s², from the motion sensor. Null: no sensor. */
  motion?: number | null;
  /** True when the phone's own processing is on (the capture reports it). Null: not known. */
  processingOn?: boolean | null;
}

export interface ListeningQualityMeter {
  update(input: ListeningQualityInput): ListeningQuality;
  reset(): void;
}

/** Seconds of 100 ms levels the sound's own level is read from. */
const WINDOW_SECONDS = 20;
/** The room with nothing playing: the last ten minutes of it, and at least five seconds before it counts. */
const ROOM_FRAMES = 6000;
const MIN_ROOM_FRAMES = 50;
// Sound standing this far over the floor is measured cleanly (the floor adds under 0.05 dB); at the lower
// figure the floor adds about 1 dB to every reading and colours the spectrum.
const MARGIN_CLEAN_DB = 20;
const MARGIN_POOR_DB = 6;
const MARGIN_MAX_PENALTY = 0.3;
// The 2 to 8 kHz bands against the 250 Hz to 1 kHz bands. Measured on 1,500 real songs (OpenMIC-2018)
// through the church path (training/scripts/tone_ratio.py, 20 Dec 2026): 1st percentile -32.1 dB, 0.2%
// under -35 and none under -38, so the penalty starts at -36 and only a heavy cover reaches it. A light
// cover or a pocket overlaps real music (a pocket model's median is -25), so sound alone cannot call
// those; the guard's covered check and the quiet and noise causes still apply to them.
const TOP_NORMAL_DB = -36;
const TOP_BLOCKED_DB = -46;
const MUFFLED_MAX_PENALTY = 0.4;
const TOP_WINDOW_SECONDS = 10;
const TOP_MIN_SECONDS = 4;
const OVERLOAD_FRACTION = 0.01;
const PEAKS_MAX_PENALTY = 0.15;
// Close to a phone microphone's own hiss (about -75 dBFS A-weighted on current phones).
const QUIET_CLEAN_DBFS = -60;
const QUIET_POOR_DBFS = -72;
const QUIET_MAX_PENALTY = 0.25;
// Holding the phone still in a hand moves it well under 0.3 m/s²; walking with it is over 1.5.
const MOTION_CALM = 0.3;
const MOTION_MOVING = 1.5;
const MOTION_MAX_PENALTY = 0.3;
const PROCESSING_PENALTY = 0.1;
// The score follows changes over a few seconds, so a single odd moment does not move it.
const SMOOTH_SECONDS = 3;

const ramp = (x: number, from: number, to: number): number => Math.max(0, Math.min(1, (x - from) / (to - from)));

function quantile(values: readonly number[], q: number): number {
  const s = [...values].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.max(0, Math.floor(q * (s.length - 1))))] as number;
}

/** Power sum of the bands whose centre lies in [low, high) Hz, in dB. */
function bandSumDb(centres: readonly number[], levelsDb: readonly number[], low: number, high: number): number {
  let p = 0;
  for (let i = 0; i < centres.length; i++) {
    const c = centres[i] as number;
    if (c >= low && c < high) p += 10 ** ((levelsDb[i] as number) / 10);
  }
  return p > 0 ? 10 * Math.log10(p) : Number.NEGATIVE_INFINITY;
}

export function createListeningQualityMeter(): ListeningQualityMeter {
  let levels: number[] = [];
  let room: number[] = [];
  // The top-against-middle figure, with its time, while program plays: a single frame swings with every
  // chord and drum hit, so the call rests on the median of the last few seconds.
  let tops: Array<[number, number]> = [];
  let lastTime: number | null = null;
  const smoothed = new Map<QualityReasonId, number>();

  return {
    update({ frame, programPresent, motion = null, processingOn = null }) {
      const dt = lastTime === null ? Infinity : Math.max(0, frame.timeSeconds - lastTime);
      lastTime = frame.timeSeconds;
      const handled = frame.guard.issues.includes("handling") || frame.guard.issues.includes("clipping");
      for (const l of frame.leqFramesDbfs) {
        if (!Number.isFinite(l) || handled) continue;
        if (programPresent === true) levels.push(l);
        else if (programPresent === false) room.push(l);
      }
      const keep = Math.round(WINDOW_SECONDS * 10);
      if (levels.length > keep) levels = levels.slice(-keep);
      if (room.length > ROOM_FRAMES) room = room.slice(-ROOM_FRAMES);

      const raw = new Map<QualityReasonId, { penalty: number; words: string }>();
      const issues = frame.guard.issues;
      if (issues.includes("silent")) raw.set("silent", { penalty: 1, words: "No sound is reaching the microphone. Check the phone is not muted or blocked." });
      if (issues.includes("covered")) raw.set("covered", { penalty: 0.5, words: "Something seems to be covering the microphone. Clear it." });

      const clip = frame.guard.clipFraction ?? (issues.includes("clipping") ? 1 : 0);
      if (issues.includes("clipping") || clip >= OVERLOAD_FRACTION) {
        raw.set("overload", { penalty: 0.6, words: "The sound is overloading the phone's microphone, so levels read low. Move the phone back from the speaker." });
      } else if (clip > 0) {
        raw.set("peaks", { penalty: PEAKS_MAX_PENALTY * ramp(clip, 0, OVERLOAD_FRACTION), words: "The loudest peaks reach the top of the phone's range, so levels may read a little low." });
      }

      if (programPresent === true && levels.length >= 50) {
        const margin = room.length < MIN_ROOM_FRAMES ? Number.POSITIVE_INFINITY : quantile(levels, 0.5) - quantile(room, 0.5);
        const share = 1 - ramp(margin, MARGIN_POOR_DB, MARGIN_CLEAN_DB);
        if (share > 0) raw.set("noise-near", { penalty: MARGIN_MAX_PENALTY * share, words: "Steady noise, such as a fan or a generator, sits close under the sound. Move the phone away from it." });

        const { centres, levelsDb } = frame.bands;
        const now = bandSumDb(centres, levelsDb, 2000, 8000) - bandSumDb(centres, levelsDb, 250, 1000);
        if (Number.isFinite(now) && !handled) tops.push([frame.timeSeconds, now]);
        tops = tops.filter(([t]) => t > frame.timeSeconds - TOP_WINDOW_SECONDS);
        const spanned = tops.length > 0 && frame.timeSeconds - (tops[0] as [number, number])[0] >= TOP_MIN_SECONDS;
        const top = spanned ? quantile(tops.map(([, v]) => v), 0.5) : Number.NaN;
        if (Number.isFinite(top)) {
          const blocked = 1 - ramp(top, TOP_BLOCKED_DB, TOP_NORMAL_DB);
          if (blocked > 0) raw.set("muffled", { penalty: MUFFLED_MAX_PENALTY * blocked, words: "The sound reaching the microphone is muffled. Make sure nothing covers it and it is not in a pocket or bag." });
        }

        const quiet = 1 - ramp(frame.level.aSlowDbfs, QUIET_POOR_DBFS, QUIET_CLEAN_DBFS);
        if (quiet > 0) raw.set("too-quiet", { penalty: QUIET_MAX_PENALTY * quiet, words: "The sound is very quiet where the phone is, so readings wander. Move nearer the speakers." });
      }

      const moving = issues.includes("handling") ? 1 : motion === null ? 0 : ramp(motion, MOTION_CALM, MOTION_MOVING);
      if (moving > 0) raw.set("moving", { penalty: MOTION_MAX_PENALTY * moving, words: "The phone is moving or being knocked. Set it down or hold it still." });
      if (processingOn === true) raw.set("processing", { penalty: PROCESSING_PENALTY, words: "The phone's own sound processing is on, so it reshapes what Etí hears." });

      // Each share eases towards its new value over a few seconds; silence and overload count at once.
      const alpha = Number.isFinite(dt) ? 1 - Math.exp(-dt / SMOOTH_SECONDS) : 1;
      const words = new Map<QualityReasonId, string>();
      const ids = new Set<QualityReasonId>([...smoothed.keys(), ...raw.keys()]);
      for (const id of ids) {
        const target = raw.get(id)?.penalty ?? 0;
        const immediate = id === "silent" || id === "overload" || id === "covered";
        const now = immediate && target > (smoothed.get(id) ?? 0) ? target : (smoothed.get(id) ?? 0) + alpha * (target - (smoothed.get(id) ?? 0));
        // A share is dropped only once its cause has gone and it has eased away; a cause still building is kept.
        if (target === 0 && now < 0.005) smoothed.delete(id);
        else smoothed.set(id, now);
        const w = raw.get(id)?.words;
        if (w) words.set(id, w);
      }
      const reasons: QualityReason[] = [];
      let score = 1;
      for (const [id, penalty] of smoothed) {
        score *= 1 - penalty;
        // A reason fading away keeps its words until it has gone.
        if (penalty >= 0.01) reasons.push({ id, penalty, words: words.get(id) ?? REASON_WORDS[id] });
      }
      reasons.sort((a, b) => b.penalty - a.penalty);
      return { score: Math.max(0, Math.min(1, score)), reasons };
    },
    reset() {
      levels = [];
      room = [];
      tops = [];
      lastTime = null;
      smoothed.clear();
    },
  };
}

const REASON_WORDS: Record<QualityReasonId, string> = {
  "noise-near": "Steady noise, such as a fan or a generator, sits close under the sound.",
  muffled: "The sound reaching the microphone is muffled.",
  peaks: "The loudest peaks reach the top of the phone's range.",
  overload: "The sound is overloading the phone's microphone.",
  "too-quiet": "The sound is very quiet where the phone is.",
  moving: "The phone is moving or being knocked.",
  processing: "The phone's own sound processing is on.",
  silent: "No sound is reaching the microphone.",
  covered: "Something seems to be covering the microphone.",
};
