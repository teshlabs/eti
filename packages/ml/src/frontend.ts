import { createRealFft } from "@eti/dsp";

/**
 * YAMNet's front end, reproduced from Google's reference code (features.py) so the model
 * sees what it was trained on: 16 kHz audio, 25 ms Hann windows every 10 ms, a 512-point
 * FFT, the magnitude spectrum folded into 64 mel bands from 125 Hz to 7500 Hz, then
 * log(mel + 0.001). Ninety-six of these frames (0.96 s) make one patch for the network.
 * tests/fixtures compare this against the reference implementation.
 */

export const SAMPLE_RATE = 16000;
export const WINDOW = 400;
export const HOP = 160;
export const FFT_SIZE = 512;
export const MEL_BANDS = 64;
export const PATCH_FRAMES = 96;
/** A new patch every 0.48 s, half a patch, as in the reference model. */
export const PATCH_HOP_FRAMES = 48;
export const LOG_OFFSET = 0.001;
const MEL_MIN_HZ = 125;
const MEL_MAX_HZ = 7500;
const BINS = FFT_SIZE / 2 + 1;

// The HTK mel scale, which TensorFlow's linear_to_mel_weight_matrix uses.
const hertzToMel = (hz: number): number => 1127 * Math.log(1 + hz / 700);

interface SparseRow {
  first: number;
  weights: Float64Array;
}

/**
 * Triangular mel filters over the FFT bins, as tf.signal.linear_to_mel_weight_matrix builds
 * them: edges evenly spaced in mel, weights computed in mel at each bin centre, and the DC bin dropped.
 */
function buildMelRows(): SparseRow[] {
  const nyquist = SAMPLE_RATE / 2;
  const melLow = hertzToMel(MEL_MIN_HZ);
  const melHigh = hertzToMel(MEL_MAX_HZ);
  const edges = Array.from({ length: MEL_BANDS + 2 }, (_, i) => melLow + ((melHigh - melLow) * i) / (MEL_BANDS + 1));
  const binMel = Array.from({ length: BINS }, (_, k) => (k === 0 ? 0 : hertzToMel((nyquist * k) / (BINS - 1))));
  const rows: SparseRow[] = [];
  for (let m = 0; m < MEL_BANDS; m++) {
    const lower = edges[m] as number;
    const centre = edges[m + 1] as number;
    const upper = edges[m + 2] as number;
    let first = -1;
    let last = -1;
    const w = new Float64Array(BINS);
    for (let k = 1; k < BINS; k++) {
      const mel = binMel[k] as number;
      const value = Math.max(0, Math.min((mel - lower) / (centre - lower), (upper - mel) / (upper - centre)));
      w[k] = value;
      if (value > 0) {
        if (first < 0) first = k;
        last = k;
      }
    }
    rows.push(first < 0 ? { first: 0, weights: new Float64Array(0) } : { first, weights: w.slice(first, last + 1) });
  }
  return rows;
}

const MEL_ROWS = buildMelRows();
const HANN = Float64Array.from({ length: WINDOW }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / WINDOW));

export interface MelFrontend {
  /** Feed 16 kHz samples; `onFrame` is called for each complete 10 ms frame with 64 log-mel values (reused, so copy to keep). */
  push(samples: Float32Array, onFrame: (frame: Float32Array) => void): void;
  reset(): void;
}

export function createMelFrontend(): MelFrontend {
  const fft = createRealFft(FFT_SIZE);
  const input = new Float64Array(FFT_SIZE);
  const re = new Float64Array(BINS);
  const im = new Float64Array(BINS);
  const magnitude = new Float64Array(BINS);
  const out = new Float32Array(MEL_BANDS);
  // Samples not yet used by a complete window. Never more than WINDOW + one input block.
  let pending = new Float32Array(0);

  function frame(samples: Float32Array, at: number): Float32Array {
    for (let i = 0; i < WINDOW; i++) input[i] = (samples[at + i] as number) * (HANN[i] as number);
    for (let i = WINDOW; i < FFT_SIZE; i++) input[i] = 0;
    fft.forward(input, re, im);
    for (let k = 0; k < BINS; k++) magnitude[k] = Math.hypot(re[k] as number, im[k] as number);
    for (let m = 0; m < MEL_BANDS; m++) {
      const row = MEL_ROWS[m] as SparseRow;
      let sum = 0;
      for (let j = 0; j < row.weights.length; j++) sum += (magnitude[row.first + j] as number) * (row.weights[j] as number);
      out[m] = Math.log(sum + LOG_OFFSET);
    }
    return out;
  }

  return {
    push(samples, onFrame) {
      let buffer = samples;
      if (pending.length > 0) {
        buffer = new Float32Array(pending.length + samples.length);
        buffer.set(pending, 0);
        buffer.set(samples, pending.length);
      }
      let at = 0;
      while (at + WINDOW <= buffer.length) {
        onFrame(frame(buffer, at));
        at += HOP;
      }
      pending = buffer.slice(at);
    },
    reset() {
      pending = new Float32Array(0);
    },
  };
}

/** Pad a whole waveform with silence the way the reference does, so it holds a whole number of patch hops. */
export function padWaveform(wave: Float32Array): Float32Array {
  const minSamples = Math.trunc((0.96 + 0.025 - 0.01) * SAMPLE_RATE);
  const hopSamples = Math.trunc(0.48 * SAMPLE_RATE);
  const padFirst = Math.max(0, minSamples - wave.length);
  const afterFirst = Math.max(wave.length, minSamples) - minSamples;
  const hops = Math.ceil(afterFirst / hopSamples);
  const padding = padFirst + hopSamples * hops - afterFirst;
  const out = new Float32Array(wave.length + padding);
  out.set(wave);
  return out;
}

/** All log-mel frames of a waveform, as the reference computes them. For tests and training parity, not the live path. */
export function logMelFrames(wave: Float32Array): Float32Array[] {
  const padded = padWaveform(wave);
  const frames: Float32Array[] = [];
  createMelFrontend().push(padded, (f) => frames.push(f.slice()));
  return frames;
}

/** Stack the frames from `start` into one patch of PATCH_FRAMES x MEL_BANDS values in row-major order. */
export function patchAt(frames: Float32Array[], start: number): Float32Array {
  const out = new Float32Array(PATCH_FRAMES * MEL_BANDS);
  for (let i = 0; i < PATCH_FRAMES; i++) out.set(frames[start + i] as Float32Array, i * MEL_BANDS);
  return out;
}
