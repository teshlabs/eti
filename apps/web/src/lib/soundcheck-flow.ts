import {
  SOUNDCHECK_GAP_SECONDS,
  SOUNDCHECK_PASSES,
  findFirstPassStart,
  slicePasses,
  soundcheckSweep,
  sweepTrain,
  type RoomMeasurement,
  type Sweep,
} from "@eti/dsp";
import { summariseRoom, type RoomSummary } from "@eti/engine";

/**
 * The room measurement as a sequence, with the microphone and speaker behind a small
 * interface so the same code runs in the app, where the I/O is Web Audio, and in tests,
 * where the I/O is a simulated room. Nothing here touches the browser.
 */

export interface SoundcheckIo {
  sampleRate: number;
  /**
   * Play `signal` through the phone's speaker or cable while recording the microphone, and
   * resolve with everything recorded, starting just before playback and ending `tailSeconds`
   * after the signal ends.
   */
  playAndRecord(signal: Float32Array, tailSeconds: number, onSeconds: (seconds: number) => void): Promise<Float32Array>;
  /**
   * Record until `isEnough` says so (it is shown the recording so far every couple of seconds),
   * or until `maxSeconds` pass. Used when something else plays the tone.
   */
  listenUntil(isEnough: (recording: Float32Array) => boolean, maxSeconds: number, onSeconds: (seconds: number) => void): Promise<Float32Array>;
}

export type Measure = (recordings: Float32Array[], sweep: Sweep) => Promise<RoomMeasurement | null>;

export type SoundcheckStage = "playing" | "listening" | "working";

export interface SoundcheckProgress {
  stage: SoundcheckStage;
  /** Which pass is sounding, 1 to 3, when that is known. */
  pass: number | null;
  /** 0 to 1 across the whole run. */
  fraction: number;
  message: string;
}

export type SoundcheckOutcome =
  | { ok: true; measurement: RoomMeasurement; summary: RoomSummary }
  | { ok: false; reason: "not-heard" | "failed"; message: string };

const NOT_HEARD = "Etí did not hear the tone. Turn the volume up a little, keep the room quiet and try again.";
const TAIL_SECONDS = 4;
const LEAD_SECONDS = 0.5;

export function soundcheckLength(sweep: Sweep): { periodSeconds: number; totalSeconds: number } {
  const periodSeconds = sweep.spec.durationSeconds + SOUNDCHECK_GAP_SECONDS;
  return { periodSeconds, totalSeconds: LEAD_SECONDS + SOUNDCHECK_PASSES * periodSeconds + TAIL_SECONDS };
}

/** The one file that carries all three passes, for playing from another device. */
export function soundcheckSignal(sampleRate: number): { sweep: Sweep; signal: Float32Array; periodSeconds: number } {
  const sweep = soundcheckSweep(sampleRate);
  const train = sweepTrain(sweep, SOUNDCHECK_PASSES, SOUNDCHECK_GAP_SECONDS, LEAD_SECONDS);
  return { sweep, signal: train.signal, periodSeconds: train.periodSeconds };
}

async function analyse(recording: Float32Array, sweep: Sweep, measure: Measure, onProgress: (p: SoundcheckProgress) => void): Promise<SoundcheckOutcome> {
  onProgress({ stage: "working", pass: null, fraction: 0.9, message: "Working out what the room does" });
  const { sampleRate } = sweep.spec;
  const start = findFirstPassStart(recording, sampleRate);
  if (start === null) return { ok: false, reason: "not-heard", message: NOT_HEARD };
  const { periodSeconds } = soundcheckLength(sweep);
  const slices = slicePasses(recording, sampleRate, start, SOUNDCHECK_PASSES, periodSeconds, sweep.spec.durationSeconds);
  if (slices.length === 0) return { ok: false, reason: "not-heard", message: NOT_HEARD };
  let measurement: RoomMeasurement | null;
  try {
    measurement = await measure(slices, sweep);
  } catch {
    return { ok: false, reason: "failed", message: "Something went wrong while working out the room. Try again." };
  }
  if (!measurement) return { ok: false, reason: "not-heard", message: NOT_HEARD };
  return { ok: true, measurement, summary: summariseRoom(measurement) };
}

/** The phone plays the three passes itself. */
export async function runSelfPlayed(io: SoundcheckIo, measure: Measure, onProgress: (p: SoundcheckProgress) => void): Promise<SoundcheckOutcome> {
  const { sweep, signal, periodSeconds } = soundcheckSignal(io.sampleRate);
  const total = LEAD_SECONDS + SOUNDCHECK_PASSES * periodSeconds + TAIL_SECONDS;
  let recording: Float32Array;
  try {
    recording = await io.playAndRecord(signal, TAIL_SECONDS, (seconds) => {
      const pass = Math.min(SOUNDCHECK_PASSES, Math.max(1, Math.floor((seconds - LEAD_SECONDS) / periodSeconds) + 1));
      onProgress({ stage: "playing", pass, fraction: Math.min(0.85, (seconds / total) * 0.85), message: `Pass ${pass} of ${SOUNDCHECK_PASSES}` });
    });
  } catch {
    return { ok: false, reason: "failed", message: "The phone could not play the tone. Stop any music or video playing on it and try again." };
  }
  return analyse(recording, sweep, measure, onProgress);
}

/** Something else (a laptop or a second phone) plays the file; this phone only listens. */
export async function runListening(io: SoundcheckIo, measure: Measure, onProgress: (p: SoundcheckProgress) => void, maxSeconds = 120): Promise<SoundcheckOutcome> {
  const { sweep } = soundcheckSignal(io.sampleRate);
  const { sampleRate } = sweep.spec;
  const { periodSeconds } = soundcheckLength(sweep);
  const needAfterStart = (SOUNDCHECK_PASSES - 1) * periodSeconds + sweep.spec.durationSeconds + TAIL_SECONDS;
  let recording: Float32Array;
  try {
    recording = await io.listenUntil(
      (so) => {
        const start = findFirstPassStart(so, sampleRate);
        return start !== null && so.length >= start + needAfterStart * sampleRate;
      },
      maxSeconds,
      (seconds) => onProgress({ stage: "listening", pass: null, fraction: Math.min(0.85, seconds / maxSeconds), message: "Waiting for the tone" }),
    );
  } catch {
    return { ok: false, reason: "failed", message: "Etí could not listen. Check the microphone and try again." };
  }
  return analyse(recording, sweep, measure, onProgress);
}
