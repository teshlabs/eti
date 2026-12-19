import {
  classIndex,
  MOMENTS,
  readInstruments,
  type Moment,
  type MomentScores,
} from "@eti/ml";
import {
  createCascade,
  highpassSection,
  lowpassSection,
  testing,
} from "@eti/dsp";
import { createMomentTracker } from "@eti/engine";
import type { HeardFrame } from "./hears";

/**
 * Praise or worship, measured on real songs. Each song is labelled by how driving it is (energy and
 * danceability from the Echo Nest features that ship with FMA), played as it was recorded, out of a
 * small speaker into a small room (how Daniel tests: a phone playing Spotify), and through a church
 * PA into a big room with people under it. The app's own recogniser and moment tracker hear each one.
 *
 * Praise is the driving end of the scale: the full band, busy drums, a quick pulse. Worship, offering,
 * a solo with keys and a choir are the calm end. So the measure is whether a driving song ends up as
 * praise and a calm song as anything but praise.
 */

export type Condition = "recorded" | "small-speaker" | "church";
export const CONDITIONS: readonly Condition[] = [
  "recorded",
  "small-speaker",
  "church",
];
export type Drive = "driving" | "calm";

const MOOD_CLASSES = [
  "Exciting music",
  "Happy music",
  "Tender music",
  "Sad music",
  "Angry music",
  "Scary music",
  "Dance music",
  "Lullaby",
] as const;
const MOOD_INDEX = MOOD_CLASSES.map((c) => classIndex(c));
/** The calm end of the scale. */
const CALM_MOMENTS: readonly Moment[] = [
  "worship",
  "offering",
  "solo-keys",
  "choir",
];
/** Frames before this are the recogniser and tracker settling, as the phone does when it starts. */
const SETTLE_SECONDS = 6;

function filtered(
  x: Float32Array,
  sections: ReturnType<typeof highpassSection>[],
): Float32Array {
  const out = new Float32Array(x.length);
  createCascade(sections).process(x, out);
  return out;
}

function drive(x: Float32Array, db: number): Float32Array {
  let peak = 0;
  for (const v of x) peak = Math.max(peak, Math.abs(v));
  const g = peak > 0 ? Math.pow(10, db / 20) / peak : 0;
  const y = x.map((v) => Math.tanh(v * g));
  let out = 0;
  for (const v of y) out = Math.max(out, Math.abs(v));
  return y.map((v) => (out > 0 ? (v / out) * peak : 0));
}

function withNoise(
  x: Float32Array,
  rate: number,
  belowDb: number,
  seed: number,
): Float32Array {
  const rms = testing.rms(x);
  const noise = testing.pinkNoise({
    sampleRate: rate,
    durationSeconds: x.length / rate,
    rms: rms * Math.pow(10, -belowDb / 20),
    seed,
  });
  const out = Float32Array.from(x);
  testing.addInto(out, noise.subarray(0, out.length));
  return out;
}

/** The song as a phone in the seats would hear it under each condition. Deterministic for a seed. */
export function heardUnder(
  condition: Condition,
  x: Float32Array,
  rate: number,
  seed: number,
): Float32Array {
  if (condition === "recorded") return x;
  if (condition === "small-speaker") {
    // A phone or Bluetooth speaker: nothing under 250 Hz, a narrow top, the amplifier pushed.
    let y = filtered(x, [
      highpassSection(250, rate),
      highpassSection(250, rate),
      highpassSection(250, rate),
      highpassSection(250, rate),
      lowpassSection(9000, rate),
      lowpassSection(9000, rate),
    ]);
    y = drive(y, 6);
    y = testing.inRoom(y, rate, 0.5, seed);
    return withNoise(y, rate, 30, seed + 1);
  }
  // A church PA into a big room, people under it, a phone microphone.
  let y = filtered(x, [
    highpassSection(70, rate),
    highpassSection(70, rate),
    lowpassSection(14000, rate),
    lowpassSection(14000, rate),
  ]);
  y = drive(y, 3);
  y = testing.inRoom(y, rate, 1.5, seed);
  y = withNoise(y, rate, 22, seed + 1);
  return filtered(y, [highpassSection(120, rate), lowpassSection(10000, rate)]);
}

export interface ClipResult {
  name: string;
  drive: Drive;
  condition: Condition;
  /** Where the moment tracker settled at the end of the clip. */
  finalMoment: Moment | null;
  /** Share of settled frames the tracker called praise, and the calm end. */
  praiseShare: number;
  calmShare: number;
  /** How many times the shown moment changed after settling. */
  momentChanges: number;
  meanShares: MomentScores;
  features: {
    tempoBpm: number | null;
    tempoStrength: number;
    onsetsPerSecond: number;
    lowOnsetsPerSecond: number;
    highOnsetsPerSecond: number;
    percussiveOnsetsPerSecond: number;
    speechModulation: number;
    variability: number;
    energy: number;
  };
  /** Mean YAMNet score of each instrument group (packages/ml/src/interim.ts), what the general ear hears. */
  groups: Record<string, number>;
  moods: Record<string, number>;
  /** Mean number of instruments other than voices claimed per settled frame. */
  bandCount: number;
  /** Share of settled frames each instrument was claimed in. */
  instruments: Record<string, number>;
}

export function summariseClip(
  name: string,
  drive: Drive,
  condition: Condition,
  frames: readonly HeardFrame[],
): ClipResult {
  const tracker = createMomentTracker();
  const settled = frames.filter((f) => f.timeSeconds >= SETTLE_SECONDS);
  let praise = 0;
  let calm = 0;
  let changes = 0;
  let last: Moment | null = null;
  for (const f of frames) {
    const state = tracker.update(f.timeSeconds, f.recog.moment);
    if (f.timeSeconds < SETTLE_SECONDS) continue;
    if (state.moment === "praise") praise++;
    if (state.moment !== null && CALM_MOMENTS.includes(state.moment)) calm++;
    if (last !== null && state.moment !== last) changes++;
    last = state.moment;
  }
  const n = Math.max(1, settled.length);
  const meanShares = Object.fromEntries(
    MOMENTS.map((m) => [
      m,
      settled.reduce((s, f) => s + f.recog.moment[m], 0) / n,
    ]),
  ) as MomentScores;
  const tempos = settled
    .map((f) => f.recog.features.tempoBpm)
    .filter((t): t is number => t !== null);
  const mean = (pick: (f: HeardFrame) => number): number =>
    settled.reduce((s, f) => s + pick(f), 0) / n;
  const moods: Record<string, number> = {};
  MOOD_CLASSES.forEach(
    (c, i) =>
      (moods[c] = mean(
        (f) => f.recog.scores[MOOD_INDEX[i] as number] as number,
      )),
  );
  const groups: Record<string, number> = {};
  for (const f of settled)
    for (const r of readInstruments(f.recog.scores))
      groups[r.id] = (groups[r.id] ?? 0) + r.score / n;
  const instruments: Record<string, number> = {};
  for (const f of settled)
    for (const d of f.frame.playing)
      instruments[d.id] = (instruments[d.id] ?? 0) + 1 / n;
  const band = mean(
    (f) =>
      f.frame.playing.filter(
        (d) =>
          !d.id.includes("voice") &&
          !d.id.includes("vocal") &&
          d.id !== "choir" &&
          d.id !== "speech",
      ).length,
  );
  return {
    name,
    drive,
    condition,
    finalMoment: tracker.state().moment,
    praiseShare: praise / n,
    calmShare: calm / n,
    momentChanges: changes,
    meanShares,
    features: {
      tempoBpm:
        tempos.length > 0
          ? (tempos.sort((a, b) => a - b)[Math.floor(tempos.length / 2)] ??
            null)
          : null,
      tempoStrength: mean((f) => f.recog.features.tempoStrength),
      onsetsPerSecond: mean((f) => f.recog.features.onsetsPerSecond),
      lowOnsetsPerSecond: mean((f) => f.recog.features.lowOnsetsPerSecond),
      highOnsetsPerSecond: mean((f) => f.recog.features.highOnsetsPerSecond),
      percussiveOnsetsPerSecond: mean(
        (f) => f.recog.features.percussiveOnsetsPerSecond,
      ),
      speechModulation: mean((f) => f.recog.features.speechModulation),
      variability: mean((f) => f.recog.features.variability),
      energy: mean((f) => f.recog.features.energy),
    },
    moods,
    groups,
    bandCount: band,
    instruments,
  };
}

export interface DriveScore {
  condition: Condition;
  clips: number;
  /** Driving songs called praise for most of the clip. */
  drivingAsPraise: number;
  /** Calm songs called praise for most of the clip: the error Daniel saw. */
  calmAsPraise: number;
  /** Mean moment changes per minute after settling. */
  changesPerMinute: number;
}

export function scoreDrive(
  results: readonly ClipResult[],
  clipSeconds: number,
): DriveScore[] {
  return CONDITIONS.map((condition) => {
    const rows = results.filter((r) => r.condition === condition);
    const driving = rows.filter((r) => r.drive === "driving");
    const calm = rows.filter((r) => r.drive === "calm");
    const share = (list: readonly ClipResult[]): number =>
      list.length === 0
        ? 0
        : list.filter((r) => r.praiseShare > 0.5).length / list.length;
    const minutes = Math.max(1e-9, (clipSeconds - SETTLE_SECONDS) / 60);
    return {
      condition,
      clips: rows.length,
      drivingAsPraise: share(driving),
      calmAsPraise: share(calm),
      changesPerMinute:
        rows.length === 0
          ? 0
          : rows.reduce((s, r) => s + r.momentChanges, 0) /
            rows.length /
            minutes,
    };
  });
}
