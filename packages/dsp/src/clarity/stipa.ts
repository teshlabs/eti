import { createFft } from "../fft";
import { createRng, gaussian } from "../testing/random";
import { STI_BANDS, stiFromIndices, transmissionIndex } from "./sti";

/**
 * STIPA: the speech transmission index measured directly, by playing a test signal through the
 * whole path (the desk, the speakers, the room) and recording it in a seat. The formula in sti.ts
 * predicts the index from the room's echo and the noise; this measures it, so it also catches what
 * the formula cannot see: a speaker that smears, a limiter that pumps, a delay line out of time.
 *
 * The signal follows the published layout of the IEC 60268-16 STIPA signal: seven bands of noise
 * half an octave wide at the octave centres, each with its intensity modulated by two frequencies
 * at depth 0.55. The frequency pairs are from Studio Six Digital's STIPA compliance note (table 1).
 * The band levels follow a male speech spectrum; they set the speech-to-noise ratio in each band
 * but not the modulation, so a small error in them moves the result little.
 */

/** The two modulation frequencies of each band, 125 Hz to 8 kHz. */
export const STIPA_MODULATION: ReadonlyArray<readonly [number, number]> = [
  [1.6, 8],
  [1, 5],
  [0.63, 3.15],
  [2, 10],
  [1.25, 6.25],
  [0.8, 4],
  [2.5, 12.5],
];
/** Depth of each of the two intensity modulations. */
export const STIPA_DEPTH = 0.55;
// Relative band levels of male speech, dB. Recalled from the standard's speech spectrum and not
// checked against the text; they only shape the signal so the room noise is weighed like speech.
const BAND_LEVELS_DB = [2.9, 2.9, -0.8, -6.8, -12.8, -18.8, -24.8] as const;

export interface StipaSignalOptions {
  sampleRate: number;
  seconds: number;
  seed?: number;
  /** Modulation depth, 0.55 for the test. 0 gives the same noise unmodulated, for tests. */
  depth?: number;
  /** Peak level of the result, dBFS. */
  peakDb?: number;
}

function nextPowerOfTwo(n: number): number {
  let size = 2;
  while (size < n) size *= 2;
  return size;
}

/**
 * Keep only the bins between `lowHz` and `highHz` (and their mirror images) of a spectrum and
 * return the real signal. A brick wall in frequency: the IIR band filters in band-filter.ts are
 * built for levels and sag by 10 dB inside an octave once made steep, which let neighbouring
 * bands into the measurement and cost a fifth of the depth of a perfect path.
 */
function bandOf(re: Float64Array, im: Float64Array, lowHz: number, highHz: number, sampleRate: number, length: number): Float64Array {
  const size = re.length;
  const fft = createFft(size);
  const br = new Float64Array(size);
  const bi = new Float64Array(size);
  const lo = Math.max(1, Math.ceil((lowHz * size) / sampleRate));
  const hi = Math.min(size / 2 - 1, Math.floor((highHz * size) / sampleRate));
  for (let k = lo; k <= hi; k++) {
    // Conjugated, so the forward transform below runs as an inverse.
    br[k] = re[k] as number;
    bi[k] = -(im[k] as number);
    br[size - k] = re[size - k] as number;
    bi[size - k] = -(im[size - k] as number);
  }
  fft.forward(br, bi);
  const out = new Float64Array(length);
  for (let i = 0; i < length; i++) out[i] = (br[i] as number) / size;
  return out;
}

/** Bands that fit under the Nyquist frequency at this sample rate. */
function usableBands(sampleRate: number): number {
  let n = 0;
  for (const fc of STI_BANDS) if (fc * Math.SQRT2 < sampleRate / 2) n++;
  return n;
}

/** The test signal. Needs a sample rate of at least 24 kHz to carry the 8 kHz band. */
export function stipaSignal(options: StipaSignalOptions): Float32Array {
  const { sampleRate, seconds } = options;
  if (usableBands(sampleRate) < STI_BANDS.length) throw new RangeError("STIPA needs a sample rate of at least 24 kHz");
  const depth = options.depth ?? STIPA_DEPTH;
  const n = Math.round(seconds * sampleRate);
  const out = new Float64Array(n);
  const rng = createRng(options.seed ?? 1);
  const size = nextPowerOfTwo(n);
  STI_BANDS.forEach((fc, k) => {
    // White noise kept to a half octave around the centre, as the standard's carriers are.
    const re = new Float64Array(size);
    const im = new Float64Array(size);
    for (let i = 0; i < size; i++) {
      re[i] = gaussian(rng);
      im[i] = gaussian(rng);
    }
    const raw = bandOf(re, im, fc * Math.pow(2, -0.25), fc * Math.pow(2, 0.25), sampleRate, n);
    let power = 0;
    for (const v of raw) power += v * v;
    const [f1, f2] = STIPA_MODULATION[k] as readonly [number, number];
    const gain = Math.pow(10, (BAND_LEVELS_DB[k] as number) / 20) / Math.sqrt(power / n || 1);
    for (let i = 0; i < n; i++) {
      const t = i / sampleRate;
      const intensity = 1 + depth * (Math.sin(2 * Math.PI * f1 * t) - Math.sin(2 * Math.PI * f2 * t));
      // The modulation is on intensity, so the carrier is scaled by its square root.
      out[i] = (out[i] as number) + (raw[i] as number) * gain * Math.sqrt(Math.max(0, intensity));
    }
  });
  // A short fade at each end so the start and stop do not click through a PA.
  const fade = Math.min(n >> 1, Math.round(0.05 * sampleRate));
  for (let i = 0; i < fade; i++) {
    const g = 0.5 - 0.5 * Math.cos((Math.PI * i) / fade);
    out[i] = (out[i] as number) * g;
    out[n - 1 - i] = (out[n - 1 - i] as number) * g;
  }
  let peak = 0;
  for (const v of out) peak = Math.max(peak, Math.abs(v));
  const scale = peak > 0 ? Math.pow(10, (options.peakDb ?? -3) / 20) / peak : 0;
  return Float32Array.from(out, (v) => v * scale);
}

export interface StipaResult {
  sti: number;
  /** Modulation transfer index of each band, 125 Hz to 8 kHz. */
  bandIndices: number[];
  /** Depth left at each band's two modulation frequencies, as a share of what was sent. */
  depths: Array<[number, number]>;
  /** Length of the steady stretch that was measured, seconds. */
  seconds: number;
}

/** Shortest steady stretch worth measuring: the slowest modulation (0.63 Hz) needs several cycles. */
export const STIPA_MIN_SECONDS = 8;
const ENVELOPE_HZ = 200;
const SKIP_SECONDS = 0.5;

/**
 * Measure a recording of the test signal. It finds the stretch where the signal plays, so the
 * recording may start before and stop after it. Returns null when there is no steady stretch of
 * at least eight seconds or the sample rate is too low for the 8 kHz band.
 */
export function measureStipa(recording: Float32Array, sampleRate: number): StipaResult | null {
  if (usableBands(sampleRate) < STI_BANDS.length) return null;
  const block = Math.max(1, Math.round(sampleRate / ENVELOPE_HZ));
  const envRate = sampleRate / block;
  const frames = Math.floor(recording.length / block);
  if (frames / envRate < STIPA_MIN_SECONDS) return null;

  // Intensity envelope of each octave band: cut the band out of the spectrum, square, average over short blocks.
  const size = nextPowerOfTwo(recording.length);
  const re = new Float64Array(size);
  const im = new Float64Array(size);
  re.set(recording);
  createFft(size).forward(re, im);
  const envelopes = STI_BANDS.map((fc) => {
    const band = bandOf(re, im, fc / Math.SQRT2, fc * Math.SQRT2, sampleRate, frames * block);
    const env = new Float64Array(frames);
    for (let j = 0; j < frames; j++) {
      let sum = 0;
      for (let i = 0; i < block; i++) {
        const y = band[j * block + i] as number;
        sum += y * y;
      }
      env[j] = sum / block;
    }
    return env;
  });

  const range = steadyStretch(envelopes, envRate);
  if (!range) return null;
  const [start, end] = range;
  const length = end - start;
  const window = new Float64Array(length);
  for (let i = 0; i < length; i++) window[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * (i + 0.5)) / length);

  const depths: Array<[number, number]> = [];
  const bandIndices = envelopes.map((env, k) => {
    const pair = STIPA_MODULATION[k] as readonly [number, number];
    const measured = pair.map((f) => {
      let re = 0;
      let im = 0;
      let dc = 0;
      for (let i = 0; i < length; i++) {
        const w = (window[i] as number) * (env[start + i] as number);
        const phase = (2 * Math.PI * f * (start + i)) / envRate;
        re += w * Math.cos(phase);
        im += w * Math.sin(phase);
        dc += w;
      }
      if (!(dc > 0)) return 0;
      // The block average is a boxcar that shaves a little off the faster modulations; put it back.
      const x = (Math.PI * f) / envRate;
      const boxcar = x === 0 ? 1 : Math.sin(x) / x;
      const m = (2 * Math.hypot(re, im)) / dc / boxcar / STIPA_DEPTH;
      return Math.min(1, m);
    }) as [number, number];
    depths.push(measured);
    return (transmissionIndex(measured[0]) + transmissionIndex(measured[1])) / 2;
  });
  return { sti: stiFromIndices(bandIndices), bandIndices, depths, seconds: length / envRate };
}

/**
 * The stretch where the signal plays: the longest run of half-second frames whose total level is
 * within 10 dB of the loudest, trimmed so the start and stop transients and the room's tail stay out.
 */
function steadyStretch(envelopes: Float64Array[], envRate: number): [number, number] | null {
  const frames = (envelopes[0] as Float64Array).length;
  const hop = Math.max(1, Math.round(envRate / 2));
  const levels: number[] = [];
  for (let s = 0; s + hop <= frames; s += hop) {
    let sum = 0;
    for (const env of envelopes) for (let i = s; i < s + hop; i++) sum += env[i] as number;
    levels.push(sum);
  }
  const loudest = Math.max(...levels);
  if (!(loudest > 0)) return null;
  const floor = loudest / 10;
  let best: [number, number] | null = null;
  let runStart = -1;
  for (let h = 0; h <= levels.length; h++) {
    const on = h < levels.length && (levels[h] as number) >= floor;
    if (on && runStart < 0) runStart = h;
    if (!on && runStart >= 0) {
      if (!best || h - runStart > best[1] - best[0]) best = [runStart, h];
      runStart = -1;
    }
  }
  if (!best) return null;
  const skip = Math.round(SKIP_SECONDS * envRate);
  const start = best[0] * hop + skip;
  const end = best[1] * hop - skip;
  if ((end - start) / envRate < STIPA_MIN_SECONDS) return null;
  return [start, end];
}
