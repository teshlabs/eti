import { MEL_BANDS } from "./frontend";

/**
 * Rhythm and speech-versus-music cues from the log-mel frames the recogniser already makes
 * every 10 ms. YAMNet knows what sounds are present; these say how they behave: how often
 * something is struck, how fast, and whether the loudness wobbles at the rate of syllables.
 * Used by the interim moment detector until the trained heads replace it.
 */

export interface RhythmFeatures {
  /** Mean level of the last second, in natural-log mel units (about -6 for quiet rooms, towards 2 for loud ones). */
  energy: number;
  /** Strikes and plucks per second, all pitches, over about 8 s. */
  onsetsPerSecond: number;
  /** The same for the low pitches only (125 to 500 Hz): kick drum and bass attacks. */
  lowOnsetsPerSecond: number;
  /** Beats per minute, or null when no steady pulse is found. */
  tempoBpm: number | null;
  /** 0 to 1, how clear the pulse is. */
  tempoStrength: number;
  /** Share of loudness wobble between 3 and 7 Hz, the rate of syllables in speech. 0 to 1. */
  speechModulation: number;
  /** Spread of the loudness over about 4 s. Low means sustained sound such as a held chord. */
  variability: number;
}

const FPS = 100;
const WINDOW = 8 * FPS;
const ENVELOPE_WINDOW = 4 * FPS;
const LOW_BANDS = 12; // 125 Hz to about 500 Hz on the 64-band mel scale
const MID_FROM = 14;
const MID_TO = 46;
const MIN_LAG = 33;
const MAX_LAG = 100;

class Ring {
  private readonly data: Float64Array;
  private writes = 0;
  constructor(readonly size: number) {
    this.data = new Float64Array(size);
  }
  push(v: number): void {
    this.data[this.writes % this.size] = v;
    this.writes++;
  }
  get length(): number {
    return Math.min(this.writes, this.size);
  }
  /** Oldest to newest, the last `n` values. */
  last(n: number): Float64Array {
    const count = Math.min(n, this.length);
    const out = new Float64Array(count);
    for (let i = 0; i < count; i++) out[i] = this.data[(this.writes - count + i) % this.size] as number;
    return out;
  }
}

function median(values: Float64Array): number {
  if (values.length === 0) return 0;
  const sorted = Float64Array.from(values).sort();
  return sorted[Math.floor(sorted.length / 2)] as number;
}

/** Count peaks above `threshold`, at least `gap` apart. */
function countPeaks(x: Float64Array, threshold: number, gap: number): number {
  let count = 0;
  let last = -gap;
  for (let i = 1; i < x.length - 1; i++) {
    const v = x[i] as number;
    if (v > threshold && v >= (x[i - 1] as number) && v > (x[i + 1] as number) && i - last >= gap) {
      count++;
      last = i;
    }
  }
  return count;
}

function goertzelPower(x: Float64Array, hz: number, rate: number): number {
  const w = (2 * Math.PI * hz) / rate;
  const coeff = 2 * Math.cos(w);
  let s1 = 0;
  let s2 = 0;
  for (let i = 0; i < x.length; i++) {
    const s = (x[i] as number) + coeff * s1 - s2;
    s2 = s1;
    s1 = s;
  }
  return (s1 * s1 + s2 * s2 - coeff * s1 * s2) / (x.length * x.length);
}

export interface RhythmTracker {
  push(frame: Float32Array): void;
  features(): RhythmFeatures;
  reset(): void;
}

export function createRhythmTracker(): RhythmTracker {
  let flux = new Ring(WINDOW);
  let lowFlux = new Ring(WINDOW);
  let mid = new Ring(ENVELOPE_WINDOW);
  let level = new Ring(FPS);
  let previous: Float32Array | null = null;

  return {
    push(frame) {
      if (frame.length !== MEL_BANDS) throw new RangeError("A frame has 64 mel bands");
      let sum = 0;
      let midSum = 0;
      for (let b = 0; b < MEL_BANDS; b++) {
        sum += frame[b] as number;
        if (b >= MID_FROM && b < MID_TO) midSum += frame[b] as number;
      }
      let all = 0;
      let low = 0;
      if (previous) {
        for (let b = 0; b < MEL_BANDS; b++) {
          // Only rises count, and tiny ones are the ordinary flutter of noise.
          const rise = (frame[b] as number) - (previous[b] as number) - 0.3;
          if (rise > 0) {
            all += rise;
            if (b < LOW_BANDS) low += rise;
          }
        }
      }
      flux.push(all);
      lowFlux.push(low);
      mid.push(midSum / (MID_TO - MID_FROM));
      level.push(sum / MEL_BANDS);
      previous = Float32Array.from(frame);
    },

    features() {
      const f = flux.last(WINDOW);
      const lf = lowFlux.last(WINDOW);
      const seconds = Math.max(1, f.length / FPS);
      // A strike must stand well above the typical flutter, which is what the median measures.
      const peakAll = countPeaks(f, Math.max(3 * median(f), 1.5), 8);
      const peakLow = countPeaks(lf, Math.max(3 * median(lf), 0.8), 8);

      // Pulse: how well the onset envelope repeats at lags from 0.33 to 1 s.
      let tempoBpm: number | null = null;
      let tempoStrength = 0;
      if (f.length >= 3 * FPS) {
        const mean = f.reduce((a, b) => a + b, 0) / f.length;
        const c = f.map((v) => v - mean);
        let zero = 0;
        for (let i = 0; i < c.length; i++) zero += (c[i] as number) ** 2;
        if (zero > 0) {
          let best = -1;
          let bestLag = 0;
          for (let lag = MIN_LAG; lag <= Math.min(MAX_LAG, c.length - 1); lag++) {
            let sum = 0;
            for (let i = lag; i < c.length; i++) sum += (c[i] as number) * (c[i - lag] as number);
            const value = sum / zero;
            if (value > best) {
              best = value;
              bestLag = lag;
            }
          }
          tempoStrength = Math.max(0, Math.min(1, best));
          if (tempoStrength >= 0.2 && peakAll / seconds >= 0.8) tempoBpm = Math.round((60 * FPS) / bestLag);
        }
      }

      // Syllable-rate wobble of the mid-range loudness, against all slow wobble.
      const env = mid.last(ENVELOPE_WINDOW);
      let speechModulation = 0;
      let variability = 0;
      if (env.length >= 2 * FPS) {
        const mean = env.reduce((a, b) => a + b, 0) / env.length;
        const centred = env.map((v) => v - mean);
        variability = Math.sqrt(centred.reduce((s, v) => s + v * v, 0) / centred.length);
        let syllable = 0;
        let total = 0;
        // Every quarter hertz from 0.5 to 25 Hz, so a wobble that falls between whole numbers is still counted.
        for (let hz = 0.5; hz <= 25; hz += 0.25) {
          const p = goertzelPower(centred, hz, FPS);
          total += p;
          if (hz >= 3 && hz <= 7) syllable += p;
        }
        speechModulation = total > 0 ? syllable / total : 0;
      }

      const lvl = level.last(FPS);
      const energy = lvl.length === 0 ? -9 : lvl.reduce((a, b) => a + b, 0) / lvl.length;
      return { energy, onsetsPerSecond: peakAll / seconds, lowOnsetsPerSecond: peakLow / seconds, tempoBpm, tempoStrength, speechModulation, variability };
    },

    reset() {
      flux = new Ring(WINDOW);
      lowFlux = new Ring(WINDOW);
      mid = new Ring(ENVELOPE_WINDOW);
      level = new Ring(FPS);
      previous = null;
    },
  };
}
