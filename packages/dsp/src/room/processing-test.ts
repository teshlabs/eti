
/**
 * Finds out whether the phone is still changing the sound it hears. The phone plays a
 * known signal from its own speaker and listens to it, and three things are looked for:
 *
 *  - gain riding: a tone that steps down 12 dB should arrive 12 dB lower; if automatic
 *    gain control is on the steps are squashed.
 *  - noise suppression: a steady tone is treated as noise and fades away over seconds.
 *  - band limiting: a 10 kHz tone should arrive about as strong, relative to a 5 kHz
 *    tone, as it was sent; phone speech paths often cut hard at 8 kHz.
 *
 * Echo cancellation shows as the phone not hearing its own tone at all.
 */

const LEAD = 0.5;
const STEADY = 4;
const STEP = 1;
const STEP_LEVELS_DB = [0, -12, 0, -12] as const;
const TONES = 1;
const TONE_HZ = 1000;
const LOW_HZ = 5000;
const HIGH_HZ = 10000;
const BASE_AMPLITUDE = 0.1; // -20 dBFS peak

export interface ProcessingTest {
  sampleRate: number;
  signal: Float32Array;
  durationSeconds: number;
}

export function createProcessingTest(sampleRate: number): ProcessingTest {
  const total = LEAD + STEADY + STEP * STEP_LEVELS_DB.length + TONES + 0.5;
  const signal = new Float32Array(Math.round(total * sampleRate));
  const put = (startSeconds: number, seconds: number, shape: (t: number) => number): void => {
    const from = Math.round(startSeconds * sampleRate);
    const n = Math.round(seconds * sampleRate);
    const fade = Math.round(0.01 * sampleRate);
    for (let i = 0; i < n; i++) {
      const edge = Math.min(1, i / fade, (n - 1 - i) / fade);
      signal[from + i] = (signal[from + i] as number) + shape(i / sampleRate) * Math.max(0, edge);
    }
  };
  put(LEAD, STEADY, (t) => BASE_AMPLITUDE * Math.sin(2 * Math.PI * TONE_HZ * t));
  STEP_LEVELS_DB.forEach((db, i) => {
    put(LEAD + STEADY + i * STEP, STEP, (t) => BASE_AMPLITUDE * Math.pow(10, db / 20) * Math.sin(2 * Math.PI * TONE_HZ * t));
  });
  const toneStart = LEAD + STEADY + STEP * STEP_LEVELS_DB.length;
  put(toneStart, TONES / 2, (t) => BASE_AMPLITUDE * Math.sin(2 * Math.PI * LOW_HZ * t));
  put(toneStart + TONES / 2, TONES / 2, (t) => BASE_AMPLITUDE * Math.sin(2 * Math.PI * HIGH_HZ * t));
  return { sampleRate, signal, durationSeconds: total };
}

export interface ProcessingVerdict {
  /** False when the phone did not hear its own signal, which echo cancellation or a low volume causes. */
  heard: boolean;
  gainRiding: boolean;
  noiseSuppression: boolean;
  bandLimited: boolean;
  /** True when even 5 kHz is much weaker than 1 kHz, which a mic with a thumb or pocket over it does. */
  covered: boolean;
  /** Spread between loud and quiet steps, dB. 12 when nothing is changing the level. */
  stepRangeDb: number;
  /** How much a steady tone faded, dB. 0 when nothing is suppressing it. */
  steadyFadeDb: number;
  /** How far a 10 kHz tone fell short of where a 5 kHz tone put it, dB. */
  highLossDb: number;
  /** How far a 5 kHz tone fell short of where a 1 kHz tone put it, dB. The phone's own small speaker accounts for some of it. */
  midLossDb: number;
  /** True when nothing is wrong. */
  clean: boolean;
}

/** Level of one frequency in a window, dB (Goertzel). */
function toneDb(x: Float32Array, from: number, to: number, hz: number, sampleRate: number): number {
  const a = Math.max(0, Math.round(from));
  const b = Math.min(x.length, Math.round(to));
  const w = (2 * Math.PI * hz) / sampleRate;
  const coeff = 2 * Math.cos(w);
  let s1 = 0;
  let s2 = 0;
  for (let i = a; i < b; i++) {
    const s = (x[i] as number) + coeff * s1 - s2;
    s2 = s1;
    s1 = s;
  }
  const power = s1 * s1 + s2 * s2 - coeff * s1 * s2;
  const n = Math.max(1, b - a);
  return 10 * Math.log10(Math.max((4 * power) / (n * n), 1e-20));
}

/**
 * Judge a recording of the processing test. The recording may start before the signal
 * does, by up to a second or so; the start of the steady tone is found and everything
 * is measured from there.
 */
export function analyseProcessingTest(recording: Float32Array, test: ProcessingTest): ProcessingVerdict {
  const fs = test.sampleRate;
  const none: ProcessingVerdict = { heard: false, gainRiding: false, noiseSuppression: false, bandLimited: false, covered: false, stepRangeDb: 0, steadyFadeDb: 0, highLossDb: 0, midLossDb: 0, clean: false };
  if (recording.length < test.signal.length * 0.9) return none;

  // Find the steady tone's start: the first window whose 1 kHz level jumps well above the quiet before.
  const win = Math.round(0.05 * fs);
  const levels: number[] = [];
  for (let i = 0; i + win <= recording.length; i += win) levels.push(toneDb(recording, i, i + win, TONE_HZ, fs));
  const sorted = [...levels].sort((a, b) => a - b);
  const floor = sorted[Math.floor(sorted.length * 0.1)] ?? -100;
  const top = sorted[sorted.length - 1] ?? -100;
  if (top - floor < 15) return none;
  const threshold = (top + floor) / 2;
  const firstWindow = levels.findIndex((l) => l >= threshold);
  if (firstWindow < 0) return none;
  // Step back to where the fade-in begins.
  const startSample = Math.max(0, firstWindow * win - Math.round(0.005 * fs));
  const at = (seconds: number): number => startSample + Math.round(seconds * fs);
  const signalEnd = test.durationSeconds - LEAD;
  if (at(signalEnd) > recording.length) return none;
  // A real playback stands well above the room; a lucky spike in room noise does not hold for four seconds.
  // The signal ends in half a second of silence, so the room's own level is read from there.
  const roomDb = toneDb(recording, at(signalEnd - 0.45), at(signalEnd - 0.05), TONE_HZ, fs);
  if (toneDb(recording, at(0.3), at(3.9), TONE_HZ, fs) - roomDb < 20) return none;

  // Gain riding: loud steps against quiet steps, each measured in the middle of its second.
  const stepLevel = (i: number): number => toneDb(recording, at(STEADY + i * STEP + 0.25), at(STEADY + i * STEP + 0.85), TONE_HZ, fs);
  const loud = (stepLevel(0) + stepLevel(2)) / 2;
  const quiet = (stepLevel(1) + stepLevel(3)) / 2;
  const stepRangeDb = loud - quiet;
  const gainRiding = stepRangeDb < 9;

  // Noise suppression: the same steady tone early and late.
  const early = toneDb(recording, at(0.3), at(1.0), TONE_HZ, fs);
  const late = toneDb(recording, at(3.2), at(3.9), TONE_HZ, fs);
  const steadyFadeDb = early - late;
  const noiseSuppression = steadyFadeDb > 3;

  // Band limiting: a 10 kHz tone against a 5 kHz tone, compared with the same ratio in what was played.
  // Below about 24 kHz sampling there is no room for a 10 kHz tone, so nothing can be said.
  const tonesAt = STEADY + STEP * STEP_LEVELS_DB.length;
  const ratio = (x: Float32Array, a: number, b: number, c: number, d: number): number => toneDb(x, c, d, HIGH_HZ, fs) - toneDb(x, a, b, LOW_HZ, fs);
  const toneStart = Math.round((LEAD + tonesAt) * fs);
  const sent = ratio(test.signal, toneStart + 0.1 * fs, toneStart + 0.4 * fs, toneStart + 0.6 * fs, toneStart + 0.9 * fs);
  const received = ratio(recording, at(tonesAt + 0.1), at(tonesAt + 0.4), at(tonesAt + 0.6), at(tonesAt + 0.9));
  const highLossDb = fs >= 24000 ? sent - received : 0;
  // A covered mic is dull from the middle of the range up, not just above 8 kHz. Speakers roll off a little, hence the margin.
  const midSent = toneDb(test.signal, toneStart + 0.1 * fs, toneStart + 0.4 * fs, LOW_HZ, fs) - toneDb(test.signal, Math.round((LEAD + 0.3) * fs), Math.round((LEAD + 0.9) * fs), TONE_HZ, fs);
  const midReceived = toneDb(recording, at(tonesAt + 0.1), at(tonesAt + 0.4), LOW_HZ, fs) - toneDb(recording, at(0.3), at(0.9), TONE_HZ, fs);
  const midLossDb = midSent - midReceived;
  const covered = midLossDb > 20;
  const bandLimited = fs >= 24000 && highLossDb > 30 && !covered;

  return { heard: true, gainRiding, noiseSuppression, bandLimited, covered, stepRangeDb, steadyFadeDb, highLossDb, midLossDb, clean: !gainRiding && !noiseSuppression && !bandLimited && !covered };
}
