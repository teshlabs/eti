import { convolveReal } from "./convolve";
import type { Sweep } from "./sweep";

export interface ImpulseResponse {
  /** The impulse response, starting just before the direct sound. Peak-normalised to 1. */
  samples: Float32Array;
  sampleRate: number;
  /** Where the direct sound sat in the recording, in samples from its start. */
  arrivalSample: number;
  /** Peak against the typical level of everything else, dB. Low means the sweep was not heard. */
  peakToNoiseDb: number;
}

export interface DeconvolveOptions {
  /** How much impulse response to keep after the arrival, seconds. Default 3. */
  lengthSeconds?: number;
  /** Seconds kept before the arrival, so a pre-ring is not cut. Default 0.003. */
  preSeconds?: number;
  /** Lowest peak-to-noise that counts as a heard sweep. Default 20 dB. */
  minPeakToNoiseDb?: number;
}

/**
 * Impulse response from a recording of a played sweep. The recording must hold the whole
 * sweep and some tail after it, but may start at any time: the direct sound is found by
 * looking for the one big peak, so the delay of the phone's audio path does not matter.
 * Returns null when no clear peak is found (the sweep was too quiet, or not played).
 */
export function deconvolveSweep(recording: Float32Array, sweep: Sweep, options: DeconvolveOptions = {}): ImpulseResponse | null {
  const { sampleRate } = sweep.spec;
  const lengthSamples = Math.round((options.lengthSeconds ?? 3) * sampleRate);
  const preSamples = Math.round((options.preSeconds ?? 0.003) * sampleRate);
  const minPeakToNoise = options.minPeakToNoiseDb ?? 20;
  const n = sweep.inverse.length;
  if (recording.length < n) return null;

  const h = convolveReal(recording, sweep.inverse);
  // Lag 0 is at index n - 1 of the full convolution. Negative lags hold the speaker's
  // harmonic distortion, and are ignored by searching from lag 0 onwards.
  const first = n - 1;
  const last = Math.min(h.length, first + recording.length - n + 1 + Math.round(0.05 * sampleRate));
  let peakIndex = first;
  let peak = 0;
  for (let i = first; i < last; i++) {
    const v = Math.abs(h[i] as number);
    if (v > peak) {
      peak = v;
      peakIndex = i;
    }
  }
  if (!(peak > 0)) return null;

  // Noise reference: root-mean-square of the region after the peak, far enough on that
  // the room's own decay no longer matters, but before the convolution's far edge.
  const refFrom = Math.min(h.length - 1, peakIndex + Math.round(1.5 * sampleRate));
  const refTo = Math.min(h.length, peakIndex + Math.round(2.5 * sampleRate));
  let sum = 0;
  let count = 0;
  for (let i = refFrom; i < refTo; i++) {
    sum += (h[i] as number) ** 2;
    count++;
  }
  const noiseRms = count > 100 ? Math.sqrt(sum / count) : Math.sqrt(meanSquareBefore(h, first, peakIndex - preSamples - Math.round(0.05 * sampleRate)));
  const peakToNoiseDb = noiseRms > 0 ? 20 * Math.log10(peak / noiseRms) : 120;
  if (peakToNoiseDb < minPeakToNoise) return null;

  const start = Math.max(first, peakIndex - preSamples);
  const end = Math.min(h.length, peakIndex + lengthSamples);
  // The convolution is only trustworthy while the recording lasts; beyond that it holds the sweep's own end.
  const samples = new Float32Array(end - start);
  for (let i = 0; i < samples.length; i++) samples[i] = (h[start + i] as number) / peak;
  return { samples, sampleRate, arrivalSample: peakIndex - first, peakToNoiseDb };
}

function meanSquareBefore(h: Float64Array, from: number, to: number): number {
  let sum = 0;
  let count = 0;
  for (let i = from; i < to; i++) {
    sum += (h[i] as number) ** 2;
    count++;
  }
  return count > 0 ? sum / count : 0;
}
