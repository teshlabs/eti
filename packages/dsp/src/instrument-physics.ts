/**
 * Instrument physics from the signal itself: the cues a model working on class labels cannot see.
 * Pure functions on Float64Array or Float32Array, no browser, no allocation beyond their results,
 * each tested on synthetic signals with known answers (instrument-physics.test.ts).
 */

type Samples = Float32Array | Float64Array;

export interface PitchEstimate {
  /** Fundamental in Hz, or null when the frame has no clear pitch. */
  hz: number | null;
  /** 0 to 1. 1 is a perfect periodic signal; noise sits near 0. */
  clarity: number;
}

/**
 * Pitch of one frame by the YIN method: the lag at which the signal best matches itself, found on
 * the cumulative-mean-normalised difference so low lags cannot win by being short.
 */
export function yinPitch(frame: Samples, sampleRate: number, minHz = 50, maxHz = 1500, threshold = 0.15): PitchEstimate {
  const maxLag = Math.min(Math.floor(sampleRate / minHz), frame.length - 2);
  const minLag = Math.max(2, Math.floor(sampleRate / maxHz));
  if (maxLag <= minLag + 1) return { hz: null, clarity: 0 };
  const half = frame.length - maxLag;
  if (half < 8) return { hz: null, clarity: 0 };
  const d = new Float64Array(maxLag + 1);
  for (let lag = 1; lag <= maxLag; lag++) {
    let sum = 0;
    for (let i = 0; i < half; i++) {
      const diff = (frame[i] as number) - (frame[i + lag] as number);
      sum += diff * diff;
    }
    d[lag] = sum;
  }
  const cmnd = new Float64Array(maxLag + 1);
  cmnd[0] = 1;
  let running = 0;
  for (let lag = 1; lag <= maxLag; lag++) {
    running += d[lag] as number;
    cmnd[lag] = running === 0 ? 1 : ((d[lag] as number) * lag) / running;
  }
  let chosen = -1;
  for (let lag = minLag; lag < maxLag; lag++) {
    if ((cmnd[lag] as number) < threshold) {
      // Walk down to the bottom of this dip.
      while (lag + 1 < maxLag && (cmnd[lag + 1] as number) < (cmnd[lag] as number)) lag++;
      chosen = lag;
      break;
    }
  }
  if (chosen < 0) return { hz: null, clarity: 0 };
  // Parabolic refinement between the neighbouring lags.
  const a = cmnd[chosen - 1] as number;
  const b = cmnd[chosen] as number;
  const c = cmnd[chosen + 1] as number;
  const denom = a - 2 * b + c;
  const shift = denom === 0 ? 0 : (0.5 * (a - c)) / denom;
  return { hz: sampleRate / (chosen + shift), clarity: Math.max(0, Math.min(1, 1 - b)) };
}

export interface ContourPoint {
  /** Seconds from the start of the signal, at the middle of the frame. */
  time: number;
  hz: number | null;
  clarity: number;
}

/** Pitch over time. Frames with no clear pitch have hz null. */
export function pitchContour(signal: Samples, sampleRate: number, frameSeconds = 0.04, hopSeconds = 0.01, minHz = 50, maxHz = 1500): ContourPoint[] {
  const size = Math.round(frameSeconds * sampleRate);
  const hop = Math.max(1, Math.round(hopSeconds * sampleRate));
  const out: ContourPoint[] = [];
  for (let start = 0; start + size <= signal.length; start += hop) {
    const p = yinPitch(signal.subarray(start, start + size), sampleRate, minHz, maxHz);
    out.push({ time: (start + size / 2) / sampleRate, hz: p.clarity >= 0.6 ? p.hz : null, clarity: p.clarity });
  }
  return out;
}

/** Distance between two frequencies in cents (hundredths of a semitone). */
export const cents = (fromHz: number, toHz: number): number => 1200 * Math.log2(toHz / fromHz);

/**
 * How far the pitch moves after a strike, in cents, signed, from the first clear pitch to the last
 * within `windowSeconds`. A talking drum's squeezed skin glides by several hundred cents in about
 * a tenth of a second; a tom, a conga or a djembe holds its pitch to within a few tens.
 */
export function glideAfterStrike(contour: readonly ContourPoint[], windowSeconds = 0.3): number {
  const pitched = contour.filter((p) => p.hz !== null);
  const first = pitched[0];
  if (!first || first.hz === null) return 0;
  let last = first;
  for (const p of pitched) if (p.time - first.time <= windowSeconds) last = p;
  return last.hz === null || last === first ? 0 : cents(first.hz, last.hz);
}

/**
 * 0 to 1: how much a struck sound looks like a talking drum. Needs a clear pitch (it is a tuned
 * drum), a glide of at least 150 cents within 0.3 s (the thing no other church instrument does),
 * and not a vibrato (a glide that returns). The score saturates at 600 cents.
 */
export function talkingDrumScore(contour: readonly ContourPoint[]): number {
  const pitched = contour.filter((p) => p.hz !== null);
  if (pitched.length < 6) return 0;
  const glide = Math.abs(glideAfterStrike(contour));
  // A vibrato wanders up and back; a talking drum's contour is one way. Net change over total travel tells them apart.
  const first = pitched[0] as ContourPoint;
  const inWindow = pitched.filter((p) => p.time - first.time <= 0.3);
  let travel = 0;
  for (let i = 1; i < inWindow.length; i++) travel += Math.abs(cents((inWindow[i - 1] as ContourPoint).hz as number, (inWindow[i] as ContourPoint).hz as number));
  const oneWay = travel === 0 ? 0 : glide / travel;
  const size = Math.min(1, Math.max(0, (glide - 150) / 450));
  return size * (oneWay >= 0.8 ? 1 : 0);
}

export interface EnvelopeShape {
  /** Seconds from the start of the sound to its peak. */
  attackSeconds: number;
  /** Seconds for the level to fall 20 dB from the peak, or null if it did not within the signal. */
  decay20Seconds: number | null;
  /** Peak of the envelope. */
  peak: number;
}

/** Amplitude envelope by rectification and a short moving average, then its attack and decay. */
export function envelopeShape(signal: Samples, sampleRate: number, smoothSeconds = 0.005): EnvelopeShape {
  const win = Math.max(1, Math.round(smoothSeconds * sampleRate));
  const env = new Float64Array(signal.length);
  let acc = 0;
  for (let i = 0; i < signal.length; i++) {
    acc += Math.abs(signal[i] as number);
    if (i >= win) acc -= Math.abs(signal[i - win] as number);
    env[i] = acc / Math.min(win, i + 1);
  }
  let peakAt = 0;
  for (let i = 1; i < env.length; i++) if ((env[i] as number) > (env[peakAt] as number)) peakAt = i;
  const peak = env[peakAt] ?? 0;
  const floor = peak * 0.1;
  let start = 0;
  while (start < peakAt && (env[start] as number) < floor) start++;
  let decay: number | null = null;
  for (let i = peakAt; i < env.length; i++) {
    if ((env[i] as number) <= peak * 0.1) {
      decay = (i - peakAt) / sampleRate;
      break;
    }
  }
  return { attackSeconds: (peakAt - start) / sampleRate, decay20Seconds: decay, peak };
}

/** Centre of mass of a magnitude spectrum, in Hz. `binHz` is the spacing between bins. */
export function spectralCentroid(magnitudes: Samples, binHz: number): number {
  let num = 0;
  let den = 0;
  for (let k = 0; k < magnitudes.length; k++) {
    const m = magnitudes[k] as number;
    num += k * binHz * m;
    den += m;
  }
  return den === 0 ? 0 : num / den;
}

/** 0 for a pure tone, near 1 for white noise: geometric over arithmetic mean of the power spectrum. */
export function spectralFlatness(magnitudes: Samples): number {
  let logSum = 0;
  let sum = 0;
  let n = 0;
  for (const m of magnitudes) {
    const p = m * m + 1e-12;
    logSum += Math.log(p);
    sum += p;
    n++;
  }
  return n === 0 ? 0 : Math.exp(logSum / n) / (sum / n);
}

export interface OnsetRhythm {
  /** Onsets per second. */
  rate: number;
  /** 0 to 1: how evenly spaced the onsets are. A shaker or a hi-hat pattern is near 1; speech and a free fill are low. */
  regularity: number;
}

/** Onset times from a list of envelope peaks: rate and regularity (1 minus the spread of the gaps over their mean). */
export function onsetRhythm(onsetTimes: readonly number[], durationSeconds: number): OnsetRhythm {
  if (onsetTimes.length < 3 || durationSeconds <= 0) return { rate: onsetTimes.length / Math.max(durationSeconds, 1e-9), regularity: 0 };
  const gaps: number[] = [];
  for (let i = 1; i < onsetTimes.length; i++) gaps.push((onsetTimes[i] as number) - (onsetTimes[i - 1] as number));
  const mean = gaps.reduce((a, b) => a + b, 0) / gaps.length;
  const variance = gaps.reduce((a, g) => a + (g - mean) ** 2, 0) / gaps.length;
  return { rate: onsetTimes.length / durationSeconds, regularity: Math.max(0, 1 - Math.sqrt(variance) / mean) };
}

/** Times, in seconds, at which the envelope jumps by more than `ratio` over its level `lookSeconds` earlier. */
export function findOnsets(signal: Samples, sampleRate: number, ratio = 2.5, lookSeconds = 0.03, minGapSeconds = 0.06): number[] {
  const win = Math.max(1, Math.round(0.005 * sampleRate));
  const look = Math.round(lookSeconds * sampleRate);
  const env = new Float64Array(Math.floor(signal.length / win));
  for (let i = 0; i < env.length; i++) {
    let s = 0;
    for (let j = 0; j < win; j++) s += Math.abs(signal[i * win + j] as number);
    env[i] = s / win;
  }
  const lookBins = Math.max(1, Math.round(look / win));
  const out: number[] = [];
  let lastAt = -Infinity;
  const peak = Math.max(...env, 1e-12);
  for (let i = lookBins; i < env.length; i++) {
    const before = env[i - lookBins] as number;
    const now = env[i] as number;
    const t = (i * win) / sampleRate;
    if (now > peak * 0.1 && now > before * ratio && t - lastAt >= minGapSeconds) {
      out.push(t);
      lastAt = t;
    }
  }
  return out;
}
