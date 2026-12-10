/**
 * Exponential sine sweep (Farina's method). A sweep that rises slowly in pitch puts
 * about the same energy in every octave and, unlike noise, lets the harmonic distortion
 * of the speakers land before the real impulse response where it can simply be cut off.
 * Deconvolving the recording with the sweep's own inverse gives the room's impulse
 * response, with a gain in signal-to-noise ratio that grows with the sweep length.
 */

export interface SweepSpec {
  sampleRate: number;
  startHz: number;
  endHz: number;
  durationSeconds: number;
  /** Raised-cosine fade at each end, so the speaker cone is not hit with a click. */
  fadeSeconds?: number;
  /** Peak amplitude, default 0.5 (leaves room before the player clips). */
  amplitude?: number;
}

export interface Sweep {
  spec: Required<SweepSpec>;
  signal: Float32Array;
  /** Time-reversed sweep with an amplitude slope of -6 dB per octave, so that sweep convolved with inverse is flat. */
  inverse: Float32Array;
}

export function createSweep(spec: SweepSpec): Sweep {
  const full: Required<SweepSpec> = { fadeSeconds: 0.05, amplitude: 0.5, ...spec };
  const { sampleRate, startHz, endHz, durationSeconds, fadeSeconds, amplitude } = full;
  if (!(startHz > 0) || !(endHz > startHz) || endHz >= sampleRate / 2) throw new RangeError("Need 0 < startHz < endHz < half the sample rate");
  if (!(durationSeconds > 0.1)) throw new RangeError("durationSeconds must be above 0.1");

  const n = Math.round(durationSeconds * sampleRate);
  const rate = Math.log(endHz / startHz) / durationSeconds; // R in the paper: growth of the pitch per second
  const k = (2 * Math.PI * startHz) / rate;
  const fadeSamples = Math.round(fadeSeconds * sampleRate);
  const signal = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / sampleRate;
    let value = Math.sin(k * (Math.exp(rate * t) - 1));
    if (i < fadeSamples) value *= 0.5 - 0.5 * Math.cos((Math.PI * i) / fadeSamples);
    else if (i >= n - fadeSamples) value *= 0.5 - 0.5 * Math.cos((Math.PI * (n - 1 - i)) / fadeSamples);
    signal[i] = value * amplitude;
  }
  const inverse = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / sampleRate;
    // Reading the sweep backwards, the pitch falls, so the amplitude must fall 6 dB per octave with it.
    inverse[i] = (signal[n - 1 - i] as number) * Math.exp(-rate * t);
  }
  return { spec: full, signal, inverse };
}

/** Several passes of the same sweep, one after another, as one buffer to play. */
export function sweepTrain(sweep: Sweep, passes: number, gapSeconds: number, leadSeconds = 0.5): { signal: Float32Array; startSeconds: number[]; periodSeconds: number } {
  const { sampleRate, durationSeconds } = sweep.spec;
  const period = durationSeconds + gapSeconds;
  const total = Math.round((leadSeconds + passes * period) * sampleRate);
  const out = new Float32Array(total);
  const startSeconds: number[] = [];
  for (let p = 0; p < passes; p++) {
    const start = leadSeconds + p * period;
    startSeconds.push(start);
    out.set(sweep.signal, Math.round(start * sampleRate));
  }
  return { signal: out, startSeconds, periodSeconds: period };
}
