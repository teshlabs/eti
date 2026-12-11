import { sti, STI_BANDS } from "@eti/dsp";
import type { RoomSummary } from "./room";

/**
 * "Can people hear the words?" The speech transmission index from the room's echo per octave (the
 * soundcheck sweep) and the speech-to-noise ratio heard in the seats: the speech level while
 * someone talks, and the noise floor between phrases. Without a soundcheck there is no echo
 * figure, so there is no answer, and the tile says so.
 */

export type ClarityWord = "Clear" | "Mostly clear" | "Hard to follow";

/** IEC 60268-16 calls 0.60 good and 0.45 fair; the words follow those bands. */
export function clarityWord(stiValue: number): ClarityWord {
  if (stiValue >= 0.6) return "Clear";
  if (stiValue >= 0.45) return "Mostly clear";
  return "Hard to follow";
}

/** The echo per band for the method, 125 Hz to 8 kHz. 8 kHz repeats 4 kHz, where the room figure ends. */
export function octaveEchoes(room: RoomSummary): number[] | null {
  const flat = room.rt60Seconds;
  const have = new Map<number, number>();
  for (const o of room.rt60ByOctave ?? []) if (o.rt60Seconds !== null) have.set(o.centreHz, o.rt60Seconds);
  if (flat === null && have.size === 0) return null;
  const fallback = flat ?? [...have.values()][0] ?? 0;
  const out = STI_BANDS.map((hz) => have.get(hz === 8000 ? 4000 : hz) ?? fallback);
  return out;
}

export type ClarityCause = "echo" | "noise" | "band" | "none";

export interface ClarityReading {
  sti: number;
  word: ClarityWord;
  snrDb: number;
  /** What to look at first when the words are not clear. */
  cause: ClarityCause;
}

/** What the tracker reads from each analysis frame. */
export interface ClarityInput {
  timeSeconds: number;
  /** A-weighted Leq of each 100 ms block since the last call, dBFS. */
  leqFramesDbfs: readonly number[];
  /** One-third-octave centres and levels now, dBFS, from the fast analyser (about 100 ms), not the 1 s smoothed one. */
  bandCentres: readonly number[];
  bandLevelsDb: readonly number[];
  /** The moment is Speaking and the phone is hearing sound. */
  speaking: boolean;
  /** The frame is clipping or being handled, so it says nothing about the room. */
  excluded: boolean;
  room: RoomSummary | null;
  bandPlaying: boolean;
  /** Level of the room in the soundcheck's silent stretch, A-weighted dBFS, when known. */
  silenceDbfs?: number | null;
}

export interface ClarityTracker {
  update(input: ClarityInput): ClarityReading | null;
  reset(): void;
}

/** Frames kept for the speech and the pauses: 300 frames of 100 ms is 30 seconds. */
const FRAMES = 300;
const FRAME_SECONDS = 0.1;
/** The ambient floor is the 5th percentile of this many seconds. */
const FLOOR_SECONDS = 600;
/** A frame this far over the floor, while someone speaks, counts as speech. */
const ACTIVE_OVER_FLOOR_DB = 10;
/** Speech frames needed, so a cough does not stand for a talker. */
const MIN_ACTIVE_FRAMES = 20;
const MIN_FRAMES = 120;
const BAND_SAMPLES = FRAMES;

const powerOf = (db: number): number => Math.pow(10, db / 10);
const dbOf = (power: number): number => (power > 0 ? 10 * Math.log10(power) : -140);
const energyMean = (dbs: readonly number[]): number => dbOf(dbs.reduce((s, v) => s + powerOf(v), 0) / Math.max(1, dbs.length));

function percentile(values: readonly number[], q: number): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * q))] as number;
}

/** Which of the seven method octaves a third-octave centre belongs to, or -1 when it is outside them. */
function octaveOf(centre: number): number {
  const k = Math.round(Math.log2(centre / 125));
  return k >= 0 && k < STI_BANDS.length && Math.abs(Math.log2(centre / (125 * Math.pow(2, k)))) <= 1 / 6 + 1e-9 ? k : -1;
}

/**
 * Reads the speech against the pauses the way a listener in the seats would: 100 ms frames, so a
 * pause of a third of a second is seen at its true depth; a floor taken from ten minutes of the
 * room, so the quietest moment ever heard is what counts as noise and not a guess; speech only from
 * frames well over that floor; and the ratio worked out in each octave, because the room and the
 * noise do not take the same share of every one.
 */
export function createClarityTracker(): ClarityTracker {
  let frames: Array<{ t: number; db: number }> = [];
  let floorFrames: number[] = [];
  let floorAt = -Infinity;
  let floorDb = Number.NEGATIVE_INFINITY;
  let bandSamples: Array<{ t: number; levels: number[]; active: boolean }> = [];
  let centres: number[] = [];

  return {
    update(input) {
      const { timeSeconds } = input;
      const n = input.leqFramesDbfs.length;
      input.leqFramesDbfs.forEach((db, i) => {
        const t = timeSeconds - (n - 1 - i) * FRAME_SECONDS;
        if (!input.excluded && db > -120) {
          floorFrames.push(db);
          if (floorFrames.length > FLOOR_SECONDS / FRAME_SECONDS) floorFrames.shift();
        }
        if (input.speaking && !input.excluded) frames.push({ t, db });
      });
      while (frames.length > FRAMES) frames.shift();
      if (!input.speaking) {
        // Words are only judged while someone talks; what was heard before is kept out of the next talk.
        frames = [];
        bandSamples = [];
        return null;
      }
      if (timeSeconds - floorAt >= 5 && floorFrames.length >= 50) {
        floorAt = timeSeconds;
        floorDb = percentile(floorFrames, 0.05);
      }
      const floor = Math.max(floorDb, input.silenceDbfs ?? Number.NEGATIVE_INFINITY);
      if (!input.excluded && input.bandLevelsDb.length > 0 && n > 0 && input.bandLevelsDb.every((v) => Number.isFinite(v))) {
        centres = [...input.bandCentres];
        const latest = input.leqFramesDbfs.slice(-1);
        bandSamples.push({ t: timeSeconds, levels: [...input.bandLevelsDb], active: energyMean(latest) >= floor + ACTIVE_OVER_FLOOR_DB });
        if (bandSamples.length > BAND_SAMPLES) bandSamples.shift();
      }
      const room = input.room;
      if (!room || frames.length < MIN_FRAMES || !Number.isFinite(floor)) return null;
      const echoes = octaveEchoes(room);
      if (echoes === null) return null;

      let active = frames.filter((f) => f.db >= floor + ACTIVE_OVER_FLOOR_DB).map((f) => f.db);
      // A talker barely over the noise has no frame 10 dB up. That is the answer, not a reason to say nothing: take the loudest fifth.
      if (active.length < MIN_ACTIVE_FRAMES) {
        const cut = percentile(frames.map((f) => f.db), 0.8);
        active = frames.filter((f) => f.db >= cut).map((f) => f.db);
      }
      const speech = energyMean(active);
      // The pauses hold the noise, but nothing under the floor of the room is believed.
      const noise = Math.max(floor, percentile(frames.map((f) => f.db), 0.1));
      const snrDb = speech - noise;

      const perOctave = octaveSnr(bandSamples, centres, snrDb);
      const value = sti({ rt60Seconds: echoes, snrDb: perOctave });
      const word = clarityWord(value);
      let cause: ClarityCause = "none";
      if (word !== "Clear") {
        // Which of the two limits is the lower index on its own tells which to name first.
        const echoOnly = sti({ rt60Seconds: echoes, snrDb: 60 });
        const noiseOnly = sti({ rt60Seconds: echoes.map(() => 0), snrDb: perOctave });
        cause = noiseOnly < echoOnly ? (input.bandPlaying ? "band" : "noise") : "echo";
      }
      return { sti: Math.round(value * 100) / 100, word, snrDb: Math.round(snrDb * 10) / 10, cause };
    },
    reset() {
      frames = [];
      floorFrames = [];
      floorAt = -Infinity;
      floorDb = Number.NEGATIVE_INFINITY;
      bandSamples = [];
    },
  };
}

/** Speech over noise in each of the seven octaves, from third-octave levels; an octave nothing was heard in takes the overall figure. */
function octaveSnr(samples: ReadonlyArray<{ levels: number[]; active: boolean }>, centres: readonly number[], overall: number): number[] {
  const speechSamples = samples.filter((s) => s.active);
  if (speechSamples.length < 3 || samples.length < 5) return STI_BANDS.map(() => overall);
  const out: number[] = [];
  for (let k = 0; k < STI_BANDS.length; k++) {
    const members = centres.map((c, i) => (octaveOf(c) === k ? i : -1)).filter((i) => i >= 0);
    if (members.length === 0) {
      out.push(overall);
      continue;
    }
    const sum = (s: { levels: number[] }): number => members.reduce((acc, i) => acc + powerOf(s.levels[i] as number), 0);
    const speech = dbOf(speechSamples.reduce((acc, s) => acc + sum(s), 0) / speechSamples.length);
    const noise = dbOf(percentile(samples.map(sum), 0.1));
    out.push(Math.min(30, Math.max(-15, speech - noise)));
  }
  return out;
}

/** One plain line for the cause, in the words the advice uses. */
export function clarityAdvice(cause: ClarityCause, mainWord: string): string | null {
  switch (cause) {
    case "echo":
      return `The room echoes. Turn the ${mainWord.toLowerCase()} down a little and cut the low mids on the voice.`;
    case "band":
      return "The band is too loud under the voice. Bring the band down.";
    case "noise":
      return "The room is noisy under the voice. Turn the voice up a little or mute open mics.";
    case "none":
      return null;
  }
}
