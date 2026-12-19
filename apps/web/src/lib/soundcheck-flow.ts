import {
  SOUNDCHECK_GAP_SECONDS,
  SOUNDCHECK_PASSES,
  createLeqMeter,
  findFirstPassStart,
  measureStipa,
  slicePasses,
  stipaSignal,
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
  | {
      ok: true;
      measurement: RoomMeasurement;
      summary: RoomSummary;
      silenceDbfs: number | null;
      /** Speech transmission index measured at this seat by the STIPA signal after the passes, or null when it was not played or not heard well enough. */
      speechClarity: number | null;
    }
  | { ok: false; reason: "not-heard" | "failed"; message: string };

const NOT_HEARD = "Etí did not hear the tone. Turn the volume up a little, keep the room quiet and try again.";
const TAIL_SECONDS = 4;
/** Quiet before the first pass, so the start of the tone is never cut off. */
export const LEAD_SECONDS = 0.5;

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

/** Quiet after the last pass before the speech test, so the third pass's echo has died before it starts. */
export const CLARITY_GAP_SECONDS = 1;
/** Length of the speech test. The standard asks for 15 to 25 seconds; the slowest modulation needs the length. */
export const CLARITY_SECONDS = 18;
const CLARITY_PEAK_DB = -6;

/**
 * Everything the desk device plays: the three passes, then the speech test. The speech test is a
 * pulsing hiss that shows how much of the shape of speech survives the speakers and the room. It
 * comes last so a phone that only knows the passes still measures the room from the same file.
 * Below 24 kHz there is no room for the test's top band, so only the passes are made.
 */
export function toneFile(sampleRate: number): { signal: Float32Array; clarityStartSeconds: number | null } {
  const { signal: passes } = soundcheckSignal(sampleRate);
  if (sampleRate < 24000) return { signal: passes, clarityStartSeconds: null };
  const test = stipaSignal({ sampleRate, seconds: CLARITY_SECONDS, seed: 1, peakDb: CLARITY_PEAK_DB });
  const startSeconds = passes.length / sampleRate + CLARITY_GAP_SECONDS;
  const start = Math.round(startSeconds * sampleRate);
  const out = new Float32Array(start + test.length + Math.round(TAIL_SECONDS * sampleRate));
  out.set(passes, 0);
  out.set(test, start);
  return { signal: out, clarityStartSeconds: startSeconds };
}

/** Where the speech test starts, in seconds after the first pass starts. */
function clarityOffsetSeconds(sweep: Sweep): number {
  return SOUNDCHECK_PASSES * soundcheckLength(sweep).periodSeconds + CLARITY_GAP_SECONDS;
}

function meanPower(recording: Float32Array, from: number, to: number): number {
  let sum = 0;
  const a = Math.max(0, from);
  const b = Math.min(recording.length, to);
  for (let i = a; i < b; i++) sum += (recording[i] as number) ** 2;
  return b > a ? sum / (b - a) : 0;
}

/**
 * The speech test, if it played: measured from just before where it should start to the end of the
 * recording. Null when the stretch is no louder than the end of the third pass's echo, as when an
 * older tone file without the test was played.
 */
export function measureClarity(recording: Float32Array, sampleRate: number, firstPassStart: number, sweep: Sweep): number | null {
  const offset = clarityOffsetSeconds(sweep);
  const at = (seconds: number): number => Math.round(firstPassStart + seconds * sampleRate);
  const quiet = meanPower(recording, at(offset - CLARITY_GAP_SECONDS - 1.5), at(offset - CLARITY_GAP_SECONDS - 0.5));
  const test = meanPower(recording, at(offset + 1), at(offset + 4));
  if (!(test > quiet * 10)) return null;
  const result = measureStipa(recording.subarray(Math.max(0, at(offset - 0.5))), sampleRate);
  return result ? result.sti : null;
}

/** Shortest stretch of silence that is worth calling a level. */
const MIN_SILENCE_SECONDS = 0.3;
/** Kept clear of the start of the recording (a tap or the phone settling) and of the sound rising into the first pass. */
const SILENCE_EDGE_SECONDS = 0.15;

/**
 * How quiet the room was before the first pass: the A-weighted level of the recording up to where the tone begins.
 * The ambient floor is seeded with it, so a service that starts in the middle of loud worship still knows how quiet
 * this room gets. Null when too little silence came first to say.
 */
export function silenceLevelDbfs(recording: Float32Array, sampleRate: number, firstPassStart: number): number | null {
  const from = Math.round(SILENCE_EDGE_SECONDS * sampleRate);
  const to = firstPassStart - Math.round(SILENCE_EDGE_SECONDS * sampleRate);
  if (to - from < MIN_SILENCE_SECONDS * sampleRate) return null;
  const meter = createLeqMeter({ sampleRate, weighting: "A" });
  meter.push(recording.subarray(from, to));
  const level = meter.levels().leq1;
  return Number.isFinite(level) && level > -120 ? level : null;
}

async function analyse(recording: Float32Array, sweep: Sweep, measure: Measure, onProgress: (p: SoundcheckProgress) => void, clarity: number | null = null): Promise<SoundcheckOutcome> {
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
  return { ok: true, measurement, summary: summariseRoom(measurement), silenceDbfs: silenceLevelDbfs(recording, sampleRate, start), speechClarity: clarity };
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
export async function runListening(io: SoundcheckIo, measure: Measure, onProgress: (p: SoundcheckProgress) => void, maxSeconds = 150): Promise<SoundcheckOutcome> {
  const { sweep } = soundcheckSignal(io.sampleRate);
  const { sampleRate } = sweep.spec;
  const { periodSeconds } = soundcheckLength(sweep);
  const needAfterStart = (SOUNDCHECK_PASSES - 1) * periodSeconds + sweep.spec.durationSeconds + TAIL_SECONDS;
  const clarityOffset = clarityOffsetSeconds(sweep);
  // Where the passes were found once all three had been heard. The room is measured from the
  // recording up to that point only, so the speech test after them never changes the room result.
  let roomStart: number | null = null;
  let recording: Float32Array;
  try {
    recording = await io.listenUntil(
      (so) => {
        if (roomStart === null) {
          const start = findFirstPassStart(so, sampleRate);
          if (start !== null && so.length >= start + needAfterStart * sampleRate) roomStart = start;
          else return false;
        }
        if (sampleRate < 24000) return true;
        const at = (seconds: number): number => (roomStart as number) + Math.round(seconds * sampleRate);
        if (so.length >= at(clarityOffset + CLARITY_SECONDS + 1.5)) return true;
        // A tone file from before the speech test: nothing follows the passes, so stop waiting.
        if (so.length >= at(clarityOffset + 4)) {
          const quiet = meanPower(so, at(clarityOffset - CLARITY_GAP_SECONDS - 1.5), at(clarityOffset - CLARITY_GAP_SECONDS - 0.5));
          if (!(meanPower(so, at(clarityOffset + 1), at(clarityOffset + 4)) > quiet * 10)) return true;
        }
        return false;
      },
      maxSeconds,
      (seconds) =>
        onProgress({
          stage: "listening",
          pass: null,
          fraction: Math.min(0.85, seconds / maxSeconds),
          message: roomStart === null ? "Waiting for the tone" : "Listening to the speech test",
        }),
    );
  } catch {
    return { ok: false, reason: "failed", message: "Etí could not listen. Check the microphone and try again." };
  }
  if (roomStart === null) return analyse(recording, sweep, measure, onProgress);
  const roomPart = recording.subarray(0, Math.min(recording.length, roomStart + Math.round(needAfterStart * sampleRate)));
  const clarity = sampleRate >= 24000 ? measureClarity(recording, sampleRate, roomStart, sweep) : null;
  return analyse(roomPart, sweep, measure, onProgress, clarity);
}
