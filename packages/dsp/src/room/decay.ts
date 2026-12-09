import { createBandFilter } from "../band-filter";

/**
 * Reverberation time from an impulse response, by Schroeder backward integration:
 * the energy still to come at each moment, which turns a noisy decay into a smooth
 * curve whose slope is the decay rate. RT60 is the time to fall 60 dB; measuring the
 * whole 60 dB is rarely possible above the noise, so the slope is fitted over a
 * shorter span and extended (T20 uses -5 to -25 dB, T10 uses -5 to -15 dB).
 */

export interface DecayResult {
  rt60Seconds: number | null;
  method: "T20" | "T10" | null;
  /** How far the decay stood above the noise, dB. A reading from under 20 dB is shaky. */
  dynamicRangeDb: number;
}

export interface DecayShape {
  /** Sample index of the direct sound. */
  peakIndex: number;
  /** Sample index where the decay sinks into the noise. */
  endIndex: number;
  /** Mean energy per sample of the noise floor. */
  noiseEnergy: number;
}

const BLOCK_SECONDS = 0.01;

/** Find the direct sound and the point where the decay meets the noise floor. */
export function decayShape(ir: ArrayLike<number>, sampleRate: number): DecayShape {
  const n = ir.length;
  let peakIndex = 0;
  let peak = 0;
  for (let i = 0; i < n; i++) {
    const v = Math.abs(ir[i] as number);
    if (v > peak) {
      peak = v;
      peakIndex = i;
    }
  }
  // The last tenth of the response is taken to be noise: by then any room decays in tens of dB.
  const noiseFrom = Math.floor(n * 0.9);
  let noiseSum = 0;
  for (let i = noiseFrom; i < n; i++) noiseSum += (ir[i] as number) ** 2;
  const noiseEnergy = n - noiseFrom > 0 ? noiseSum / (n - noiseFrom) : 0;

  const block = Math.max(8, Math.round(BLOCK_SECONDS * sampleRate));
  let endIndex = n;
  let quiet = 0;
  for (let start = peakIndex + block; start + block <= n; start += block) {
    let sum = 0;
    for (let i = start; i < start + block; i++) sum += (ir[i] as number) ** 2;
    const mean = sum / block;
    // Three quiet blocks in a row: one dip in a noisy decay is not the end of it.
    if (mean <= noiseEnergy * 2) {
      quiet++;
      if (quiet === 3) {
        endIndex = start - 2 * block;
        break;
      }
    } else quiet = 0;
  }
  return { peakIndex, endIndex, noiseEnergy };
}

export function reverberationTime(ir: ArrayLike<number>, sampleRate: number): DecayResult {
  const none: DecayResult = { rt60Seconds: null, method: null, dynamicRangeDb: 0 };
  if (ir.length < sampleRate * 0.2) return none;
  const { peakIndex, endIndex, noiseEnergy } = decayShape(ir, sampleRate);
  const len = endIndex - peakIndex;
  if (len < sampleRate * 0.05) return none;

  // Backward integration with the noise taken out, so the floor does not flatten the end of the curve.
  const edc = new Float64Array(len);
  let acc = 0;
  for (let i = len - 1; i >= 0; i--) {
    const e = (ir[peakIndex + i] as number) ** 2 - noiseEnergy;
    acc += e > 0 ? e : 0;
    edc[i] = acc;
  }
  const total = edc[0] as number;
  if (!(total > 0)) return none;
  const db = new Float64Array(len);
  for (let i = 0; i < len; i++) db[i] = 10 * Math.log10(Math.max((edc[i] as number) / total, 1e-30));

  // Dynamic range: the loudest instant against the noise floor.
  const peakEnergy = (ir[peakIndex] as number) ** 2;
  const dynamicRangeDb = noiseEnergy > 0 ? 10 * Math.log10(peakEnergy / noiseEnergy) : 120;

  const fit = (lowDb: number, highDb: number): number | null => {
    let i1 = -1;
    let i2 = -1;
    for (let i = 0; i < len; i++) {
      if (i1 < 0 && (db[i] as number) <= lowDb) i1 = i;
      if ((db[i] as number) <= highDb) {
        i2 = i;
        break;
      }
    }
    if (i1 < 0 || i2 <= i1 + 3) return null;
    // Least squares line through the span.
    let sx = 0, sy = 0, sxx = 0, sxy = 0;
    const m = i2 - i1 + 1;
    for (let i = i1; i <= i2; i++) {
      const x = i / sampleRate;
      const y = db[i] as number;
      sx += x;
      sy += y;
      sxx += x * x;
      sxy += x * y;
    }
    const slope = (m * sxy - sx * sy) / (m * sxx - sx * sx);
    return slope < 0 ? -60 / slope : null;
  };

  const t20 = fit(-5, -25);
  if (t20 !== null && dynamicRangeDb >= 30) return { rt60Seconds: t20, method: "T20", dynamicRangeDb };
  const t10 = fit(-5, -15);
  if (t10 !== null && dynamicRangeDb >= 20) return { rt60Seconds: t10, method: "T10", dynamicRangeDb };
  return { rt60Seconds: null, method: null, dynamicRangeDb };
}

export const OCTAVE_CENTRES = [125, 250, 500, 1000, 2000, 4000] as const;

export interface OctaveDecay {
  centreHz: number;
  rt60Seconds: number | null;
}

/** RT60 in octave bands, by filtering the impulse response and measuring each. */
export function reverberationByOctave(ir: Float32Array, sampleRate: number): OctaveDecay[] {
  return OCTAVE_CENTRES.map((centreHz) => {
    const filter = createBandFilter(centreHz / Math.SQRT2, centreHz * Math.SQRT2, sampleRate);
    const out = new Float32Array(ir.length);
    filter.process(ir, out);
    return { centreHz, rt60Seconds: reverberationTime(out, sampleRate).rt60Seconds };
  });
}
