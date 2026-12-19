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
  /**
   * The same for the top of the range (about 3.5 to 7.5 kHz): hi-hat, shaker, tambourine, the bright
   * edge of a snare. A busy top is what a full praise band adds over a mellow worship one, and it
   * survives a small speaker that loses the kick entirely.
   */
  highOnsetsPerSecond: number;
  /**
   * Strikes that rise across most of the range at once, per second: a drum or a percussion hit. A sung
   * or played note rises in a few bands only, so a melody, a pad or a choir changing chord does not
   * count, which the low-pitch count above cannot tell apart from a kick through a phone microphone.
   */
  percussiveOnsetsPerSecond: number;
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
const HIGH_FROM = 48; // about 3.5 kHz up to the top band, 7.5 kHz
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
    for (let i = 0; i < count; i++)
      out[i] = this.data[(this.writes - count + i) % this.size] as number;
    return out;
  }
}

function median(values: Float64Array): number {
  if (values.length === 0) return 0;
  const sorted = Float64Array.from(values).sort();
  return sorted[Math.floor(sorted.length / 2)] as number;
}

function percentile(values: Float64Array, q: number): number {
  if (values.length === 0) return 0;
  const sorted = Float64Array.from(values).sort();
  return sorted[
    Math.min(sorted.length - 1, Math.floor(q * sorted.length))
  ] as number;
}

/** Count peaks above `threshold`, at least `gap` apart. */
function countPeaks(x: Float64Array, threshold: number, gap: number): number {
  let count = 0;
  let last = -gap;
  for (let i = 1; i < x.length - 1; i++) {
    const v = x[i] as number;
    if (
      v > threshold &&
      v >= (x[i - 1] as number) &&
      v > (x[i + 1] as number) &&
      i - last >= gap
    ) {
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
  let highFlux = new Ring(WINDOW);
  let spreadRing = new Ring(WINDOW);
  let recentPeak = -Infinity;
  let mid = new Ring(ENVELOPE_WINDOW);
  let level = new Ring(FPS);
  let previous: Float32Array | null = null;

  return {
    push(frame) {
      if (frame.length !== MEL_BANDS)
        throw new RangeError("A frame has 64 mel bands");
      let sum = 0;
      let midSum = 0;
      for (let b = 0; b < MEL_BANDS; b++) {
        sum += frame[b] as number;
        if (b >= MID_FROM && b < MID_TO) midSum += frame[b] as number;
      }
      let all = 0;
      let low = 0;
      let high = 0;
      let rising = 0;
      // Log levels wobble as much in a faint hiss as in a loud hat, so a bright band only counts when
      // it is within 40 dB (9.2 in natural-log power) of the loudest the sound has been lately. The
      // reference falls 20 dB a second, so a song that goes quiet is still heard within a few seconds.
      let loudest = -Infinity;
      for (let b = 0; b < MEL_BANDS; b++)
        loudest = Math.max(loudest, frame[b] as number);
      recentPeak = Math.max(loudest, recentPeak - 0.046);
      if (previous) {
        for (let b = 0; b < MEL_BANDS; b++) {
          // Only rises count, and tiny ones are the ordinary flutter of noise.
          const rise = (frame[b] as number) - (previous[b] as number) - 0.3;
          // A clear rise, about 3 dB in 10 ms, in a band within 20 dB of the loudest: a sine's faint skirt rises with each note too.
          if (rise > 0.4 && (frame[b] as number) > recentPeak - 4.6) rising++;
          if (rise > 0) {
            all += rise;
            if (b < LOW_BANDS) low += rise;
            if (b >= HIGH_FROM && (frame[b] as number) > recentPeak - 9.2)
              high += rise;
          }
        }
      }
      flux.push(all);
      lowFlux.push(low);
      highFlux.push(high);
      spreadRing.push(rising / MEL_BANDS);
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
      const hf = highFlux.last(WINDOW);
      // Hats are quick: 60 ms apart is a sixteenth note at 250 BPM, so nothing real is merged. A strike
      // must also reach a fifth of the strong ones (the 95th percentile), so the shimmer of a bright
      // bed between hits is not counted as hits.
      const peakHigh = countPeaks(
        hf,
        Math.max(3 * median(hf), 0.8, 0.2 * percentile(hf, 0.95)),
        6,
      );
      // A hit lifts at least a third of the bands in one frame; 80 ms apart allows sixteenths at 180 BPM.
      const peakSpread = countPeaks(spreadRing.last(WINDOW), 0.33, 8);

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
          for (
            let lag = MIN_LAG;
            lag <= Math.min(MAX_LAG, c.length - 1);
            lag++
          ) {
            let sum = 0;
            for (let i = lag; i < c.length; i++)
              sum += (c[i] as number) * (c[i - lag] as number);
            const value = sum / zero;
            if (value > best) {
              best = value;
              bestLag = lag;
            }
          }
          tempoStrength = Math.max(0, Math.min(1, best));
          if (tempoStrength >= 0.2 && peakAll / seconds >= 0.8)
            tempoBpm = Math.round((60 * FPS) / bestLag);
        }
      }

      // Syllable-rate wobble of the mid-range loudness, against all slow wobble.
      const env = mid.last(ENVELOPE_WINDOW);
      let speechModulation = 0;
      let variability = 0;
      if (env.length >= 2 * FPS) {
        const mean = env.reduce((a, b) => a + b, 0) / env.length;
        const centred = env.map((v) => v - mean);
        variability = Math.sqrt(
          centred.reduce((s, v) => s + v * v, 0) / centred.length,
        );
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
      const energy =
        lvl.length === 0 ? -9 : lvl.reduce((a, b) => a + b, 0) / lvl.length;
      return {
        energy,
        onsetsPerSecond: peakAll / seconds,
        lowOnsetsPerSecond: peakLow / seconds,
        highOnsetsPerSecond: peakHigh / seconds,
        percussiveOnsetsPerSecond: peakSpread / seconds,
        tempoBpm,
        tempoStrength,
        speechModulation,
        variability,
      };
    },

    reset() {
      flux = new Ring(WINDOW);
      lowFlux = new Ring(WINDOW);
      highFlux = new Ring(WINDOW);
      spreadRing = new Ring(WINDOW);
      recentPeak = -Infinity;
      mid = new Ring(ENVELOPE_WINDOW);
      level = new Ring(FPS);
      previous = null;
    },
  };
}
