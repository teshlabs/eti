import { createRng, gaussian } from "./random";

/**
 * Synthetic signals with known answers, for testing every DSP function. They are
 * pure and deterministic: the same arguments always give the same samples.
 */

export interface SignalSpec {
  sampleRate: number;
  durationSeconds: number;
}

function sampleCount(spec: SignalSpec): number {
  if (!(spec.sampleRate > 0) || !(spec.durationSeconds >= 0)) {
    throw new RangeError("sampleRate must be positive and durationSeconds not negative");
  }
  return Math.round(spec.sampleRate * spec.durationSeconds);
}

export interface SineSpec extends SignalSpec {
  frequency: number;
  /** Peak amplitude. Default 1. */
  amplitude?: number;
  /** Starting phase in radians. Default 0. */
  phase?: number;
}

/** Steady sine. RMS is amplitude / sqrt(2). */
export function sine(spec: SineSpec): Float32Array {
  const n = sampleCount(spec);
  const amplitude = spec.amplitude ?? 1;
  const phase = spec.phase ?? 0;
  const w = (2 * Math.PI * spec.frequency) / spec.sampleRate;
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = amplitude * Math.sin(w * i + phase);
  return out;
}

export interface PinkNoiseSpec extends SignalSpec {
  /** Target RMS of the result. Default 0.1. */
  rms?: number;
  /** Seed for repeatable noise. Default 1. */
  seed?: number;
}

/**
 * Pink noise: power falls 3 dB per octave, so every octave carries equal energy.
 * Uses Paul Kellet's filter on white noise, then scales to the requested RMS.
 */
export function pinkNoise(spec: PinkNoiseSpec): Float32Array {
  const n = sampleCount(spec);
  const rng = createRng(spec.seed ?? 1);
  const out = new Float32Array(n);
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
  for (let i = 0; i < n; i++) {
    const white = gaussian(rng);
    b0 = 0.99886 * b0 + white * 0.0555179;
    b1 = 0.99332 * b1 + white * 0.0750759;
    b2 = 0.969 * b2 + white * 0.153852;
    b3 = 0.8665 * b3 + white * 0.3104856;
    b4 = 0.55 * b4 + white * 0.5329522;
    b5 = -0.7616 * b5 - white * 0.016898;
    out[i] = b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362;
    b6 = white * 0.115926;
  }
  scaleToRms(out, spec.rms ?? 0.1);
  return out;
}

export interface DecayingImpulseSpec extends SignalSpec {
  /** Time for the energy to fall by 60 dB, in seconds. */
  rt60Seconds: number;
  /** Seed for the noise tail. Default 1. */
  seed?: number;
}

/**
 * A room-like impulse response with a known RT60: a unit impulse at sample 0 followed
 * by a noise tail whose amplitude falls exponentially, so energy is down 60 dB at
 * rt60Seconds. Amplitude decays as 10^(-3 t / rt60) because -60 dB of energy is
 * -60 dB of amplitude.
 */
export function decayingImpulse(spec: DecayingImpulseSpec): Float32Array {
  if (!(spec.rt60Seconds > 0)) throw new RangeError("rt60Seconds must be positive");
  const n = sampleCount(spec);
  const rng = createRng(spec.seed ?? 1);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / spec.sampleRate;
    out[i] = gaussian(rng) * Math.pow(10, (-3 * t) / spec.rt60Seconds);
  }
  // The direct sound dominates the tail, as in a real room.
  if (n > 0) out[0] = 1;
  return out;
}

export interface FeedbackToneSpec extends SignalSpec {
  frequency: number;
  /** Amplitude at t = 0. Default 0.001. */
  startAmplitude?: number;
  /** Exponential growth in dB per second. Real ringing grows at a few to tens of dB/s. */
  growthDbPerSecond: number;
  /** Amplitude is held here once reached, as a real system saturates. Default 1. */
  ceilingAmplitude?: number;
}

/** A sine whose amplitude grows exponentially: the signature of acoustic feedback. */
export function feedbackTone(spec: FeedbackToneSpec): Float32Array {
  const n = sampleCount(spec);
  const start = spec.startAmplitude ?? 0.001;
  const ceiling = spec.ceilingAmplitude ?? 1;
  const w = (2 * Math.PI * spec.frequency) / spec.sampleRate;
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / spec.sampleRate;
    const amplitude = Math.min(ceiling, start * Math.pow(10, (spec.growthDbPerSecond * t) / 20));
    out[i] = amplitude * Math.sin(w * i);
  }
  return out;
}

/** RMS of a block of samples. Zero for an empty block. */
export function rms(samples: ArrayLike<number>): number {
  if (samples.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < samples.length; i++) {
    const v = samples[i] ?? 0;
    sum += v * v;
  }
  return Math.sqrt(sum / samples.length);
}

function scaleToRms(samples: Float32Array, target: number): void {
  const current = rms(samples);
  if (current === 0) return;
  const gain = target / current;
  for (let i = 0; i < samples.length; i++) samples[i] = (samples[i] ?? 0) * gain;
}
