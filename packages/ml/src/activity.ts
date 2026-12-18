import { classIndices, groupScore } from "./classes";
import { instrumentNode, type InstrumentFrame } from "./instruments";

/**
 * What kind of sound is in the room, decided before any instrument is named. The instrument heads
 * were trained only on music (Etí Church Bench), so on anything else their answers mean nothing: at
 * 5 am with only a distant generator running, the round 3 head read "Keys" at 99%. YAMNet itself
 * was trained on AudioSet's 521 everyday classes, music, speech, engines and silence among them, so
 * its own class scores are the evidence here.
 *
 * Measured on this repo's evaluation set (tools/replay/src/hears-cli.ts, 2026-12-18), the median
 * "Music" score was at most 0.02 on 21 kinds of everyday noise and 11 synthetic quiet rooms, and at
 * least 0.55 on 9 music recordings (a solo trumpet was the lowest); single noise frames reached 0.64,
 * which is why the decision is made over about two seconds rather than one frame.
 */

export type Activity = "music" | "speech" | "room-noise" | "silence";

export const ACTIVITY_WORDS: Record<Activity, string> = {
  music: "Music",
  speech: "Speech",
  "room-noise": "Room noise",
  silence: "Silence",
};

export interface ActivityReading {
  activity: Activity;
  /** Evidence of music over the last two seconds, 0 to 1. */
  music: number;
  /** Evidence of speech over the last two seconds, 0 to 1. */
  speech: number;
}

const MUSIC = classIndices([
  "Music",
  "Musical instrument",
  "Singing",
  "Choir",
  "A capella",
  "Vocal music",
  "Gospel music",
  "Christian music",
  "Keyboard (musical)",
  "Piano",
  "Electric piano",
  "Organ",
  "Synthesizer",
  "Guitar",
  "Bass guitar",
  "Drum kit",
  "Violin, fiddle",
  "Bowed string instrument",
  "Brass instrument",
  "Trumpet",
  "Saxophone",
  "Flute",
]);
const SPEECH = classIndices(["Speech", "Conversation", "Narration, monologue"]);
const SILENCE = classIndices(["Silence"]);

/** Frames averaged: four patches is about two seconds, long enough to outlast a knock or a single odd frame. */
export const ACTIVITY_FRAMES = 4;
/** Music starts counting from this average and stops below the lower one, so a quiet bar does not flicker. */
export const MUSIC_ON = 0.3;
export const MUSIC_OFF = 0.15;
export const SPEECH_ON = 0.4;
export const SPEECH_OFF = 0.2;
const SILENCE_AT = 0.5;

export interface ActivityGate {
  next(scores: Float32Array): ActivityReading;
  reset(): void;
}

export function createActivityGate(frames = ACTIVITY_FRAMES): ActivityGate {
  const music: number[] = [];
  const speech: number[] = [];
  const silence: number[] = [];
  let musicOn = false;
  let speechOn = false;
  const mean = (a: readonly number[]): number => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : 0);
  const push = (a: number[], v: number): void => {
    a.push(v);
    if (a.length > frames) a.shift();
  };
  return {
    next(scores) {
      push(music, groupScore(scores, MUSIC));
      push(speech, groupScore(scores, SPEECH));
      push(silence, groupScore(scores, SILENCE));
      const m = mean(music);
      const s = mean(speech);
      musicOn = musicOn ? m >= MUSIC_OFF : m >= MUSIC_ON;
      speechOn = speechOn ? s >= SPEECH_OFF : s >= SPEECH_ON;
      // Singing over a band is music; a preacher with keys under him is music too, since the band is in use.
      const activity: Activity = musicOn ? "music" : speechOn ? "speech" : mean(silence) >= SILENCE_AT ? "silence" : "room-noise";
      return { activity, music: m, speech: s };
    },
    reset() {
      music.length = 0;
      speech.length = 0;
      silence.length = 0;
      musicOn = false;
      speechOn = false;
    },
  };
}

/**
 * A frame as the room allows it. With music, every claim stands. With speech alone, only voices can
 * be named, since the head's instrument outputs mean nothing on a talking voice. With nothing but
 * room noise or silence, nothing is named at all, and the frame says which it was.
 */
export function gateFrame(frame: InstrumentFrame, reading: ActivityReading): InstrumentFrame {
  if (reading.activity === "music") return { ...frame, heard: "music" };
  if (reading.activity === "speech") {
    return {
      ...frame,
      playing: frame.playing.filter((d) => instrumentNode(d.id)?.family === "voices"),
      unsure: frame.unsure.filter((f) => f === "voices"),
      heard: "speech",
    };
  }
  return { ...frame, playing: [], unsure: [], heard: reading.activity };
}
