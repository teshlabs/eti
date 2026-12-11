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

/** Keeps the last 30 seconds of the A-weighted level, one sample a second, while someone speaks. */
export interface ClarityTracker {
  /** Add the level now. `speaking` is true when the moment is Speaking and someone is talking. */
  update(timeSeconds: number, levelDb: number, speaking: boolean, room: RoomSummary | null, bandPlaying: boolean): ClarityReading | null;
  reset(): void;
}

const WINDOW_SECONDS = 30;
const MIN_SAMPLES = 12;

export function createClarityTracker(): ClarityTracker {
  let times: number[] = [];
  let levels: number[] = [];
  let lastTime = -Infinity;
  return {
    update(timeSeconds, levelDb, speaking, room, bandPlaying) {
      if (!speaking) return null;
      if (timeSeconds - lastTime >= 1) {
        lastTime = timeSeconds;
        times.push(timeSeconds);
        levels.push(levelDb);
        while (times.length > 0 && (times[0] as number) < timeSeconds - WINDOW_SECONDS) {
          times.shift();
          levels.shift();
        }
      }
      if (!room || levels.length < MIN_SAMPLES) return null;
      const echoes = octaveEchoes(room);
      if (echoes === null) return null;
      const sorted = [...levels].sort((a, b) => a - b);
      // The pauses between phrases hold the noise; the phrases themselves hold the speech.
      const noise = sorted[Math.floor(sorted.length * 0.1)] as number;
      const speech = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.8))] as number;
      const snrDb = speech - noise;
      const value = sti({ rt60Seconds: echoes, snrDb });
      const word = clarityWord(value);
      let cause: ClarityCause = "none";
      if (word !== "Clear") {
        // Which of the two limits is the lower index on its own tells which to name first.
        const echoOnly = sti({ rt60Seconds: echoes, snrDb: 60 });
        const noiseOnly = sti({ rt60Seconds: echoes.map(() => 0), snrDb });
        cause = noiseOnly < echoOnly ? (bandPlaying ? "band" : "noise") : "echo";
      }
      return { sti: Math.round(value * 100) / 100, word, snrDb: Math.round(snrDb * 10) / 10, cause };
    },
    reset() {
      times = [];
      levels = [];
      lastTime = -Infinity;
    },
  };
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
