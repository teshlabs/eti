/**
 * The early feedback warning: a loop that is getting close to ringing, seconds before it rings.
 *
 * As the loop gain at one pitch climbs towards 0 dB, the closed loop boosts that pitch more and more:
 * by 1 / (1 - g), which is 6 dB at 6 dB under the limit, 11 dB at 3 dB under and 19 dB at 1 dB under,
 * in a band that gets narrower as it gets taller. Whatever the band plays, and in silence too, the
 * room's sound then carries a narrow peak at that pitch, standing over its neighbours and climbing as the
 * fader goes up. A note also makes a narrow peak, but it comes with overtones and moves with the music;
 * a steady tone (a test tone, a held organ pipe) makes one that does not climb. So the warning is a
 * narrow peak in the averaged spectrum that holds one pitch, has no strong overtones, stands well clear
 * of the spectrum around it, and has been climbing steadily for several seconds.
 */

export interface EarlyWarningOptions {
  sampleRate: number;
  fftSize: number;
  /** Seconds between calls to update. */
  frameIntervalSeconds: number;
  /** Time constant of the averaged spectrum, seconds. Default 1. */
  averageSeconds?: number;
  /** Seconds between looks at the averaged spectrum. Default 0.25. */
  lookSeconds?: number;
  /** Lowest and highest pitch watched, Hz. Default 150 and 8000: PA feedback lives in between. */
  lowHz?: number;
  highHz?: number;
  /** Height over the surrounding spectrum a peak needs to be followed at all, dB. Default 8. */
  followDb?: number;
  /** Height it needs to warn, dB. Default 14 (about 1.5 dB under the loop's limit). */
  warnDb?: number;
  /** Seconds a peak must hold its pitch before it can warn. Default 8. */
  holdSeconds?: number;
  /** Window the climb is fitted over, seconds. Default 8. */
  climbWindowSeconds?: number;
  /** Climb needed, dB per second. Default 0.25. */
  minClimbDbPerSecond?: number;
  /** Fastest climb that still reads as a fader going up rather than a note coming in, dB per second. Default 3. */
  maxClimbDbPerSecond?: number;
  /** How straight the climb must be, R squared. Default 0.6. */
  minFit?: number;
  /** Seconds the line must stay in the spectrum's floor: its height is read from the least of the averaged
   *  spectra over this long, so a note that comes and goes with the chords drops out. Default 3. */
  floorSeconds?: number;
}

export interface EarlyWarning {
  frequency: number;
  /** How far the peak stands over the spectrum around it, dB. */
  heightDb: number;
  /** Its climb over the fitted window, dB per second. */
  climbDbPerSecond: number;
}

export interface EarlyWarningDetector {
  /** Feed one power spectrum (mean square per bin, fftSize / 2 + 1 long). Returns the warning, or null. */
  update(power: Float64Array): EarlyWarning | null;
  reset(): void;
}

interface Candidate {
  bin: number;
  /** Height at each look, newest last. */
  heights: number[];
  firstLook: number;
  lastLook: number;
  /** The line's own power, frame by frame (unaveraged), newest last. */
  raw: number[];
}

// The spectrum around a peak is read from this many bins either side, skipping the peak's own skirt.
const REFERENCE_BINS = 24;
const SKIRT_BINS = 3;
// A peak this close to the last look's is the same peak.
const MATCH_BINS = 1.5;
// A peak missing for this long is forgotten.
const FORGET_SECONDS = 1.0;
// An overtone (or the note below, when the peak is itself an overtone) within this many dB of the peak's
// height marks it as a note, not a loop.
const OVERTONE_MARGIN_DB = 6;
// A loop close to its limit is a very narrow filter on whatever reaches the microphone, so its line's
// power flickers from frame to frame as filtered noise does (a spread near 1 times its mean). A held note
// or a test tone is a steady sinusoid, whose line barely flickers. Frames of the line's power kept, and
// the least spread that counts as noise-like.
const RAW_FRAMES = 100;
const MIN_FLICKER = 0.45;
// The averaged spectrum needs this long to settle before any climb in it means anything.
const SETTLE_SECONDS = 5;

function median(values: number[]): number {
  const s = values.slice().sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? (s[m] as number) : ((s[m - 1] as number) + (s[m] as number)) / 2;
}

function slopeFit(ys: number[], dt: number): { slope: number; r2: number } {
  const n = ys.length;
  const mx = (n - 1) / 2;
  let my = 0;
  for (const y of ys) my += y;
  my /= n;
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  for (let i = 0; i < n; i++) {
    const dx = i - mx;
    const dy = (ys[i] as number) - my;
    sxy += dx * dy;
    sxx += dx * dx;
    syy += dy * dy;
  }
  return { slope: sxx > 0 ? sxy / sxx / dt : 0, r2: syy > 1e-12 ? (sxy * sxy) / (sxx * syy) : 0 };
}

export function createEarlyWarning(options: EarlyWarningOptions): EarlyWarningDetector {
  const { sampleRate, fftSize, frameIntervalSeconds: dt } = options;
  if (!(dt > 0) || !(sampleRate > 0) || !(fftSize > 0)) throw new RangeError("sampleRate, fftSize and frameIntervalSeconds must be positive");
  const binHz = sampleRate / fftSize;
  const bins = fftSize / 2 + 1;
  const alpha = Math.exp(-dt / (options.averageSeconds ?? 1));
  const lookFrames = Math.max(1, Math.round((options.lookSeconds ?? 0.25) / dt));
  const lookSeconds = lookFrames * dt;
  const lo = Math.max(REFERENCE_BINS + 1, Math.floor((options.lowHz ?? 150) / binHz));
  const hi = Math.min(bins - REFERENCE_BINS - 2, Math.ceil((options.highHz ?? 8000) / binHz));
  const followDb = options.followDb ?? 8;
  const warnDb = options.warnDb ?? 14;
  const holdLooks = Math.round((options.holdSeconds ?? 8) / lookSeconds);
  const climbLooks = Math.max(4, Math.round((options.climbWindowSeconds ?? 8) / lookSeconds));
  const minClimb = options.minClimbDbPerSecond ?? 0.25;
  const maxClimb = options.maxClimbDbPerSecond ?? 3;
  const minFit = options.minFit ?? 0.6;
  const floorLooks = Math.max(1, Math.round((options.floorSeconds ?? 3) / lookSeconds));
  const forgetLooks = Math.max(1, Math.round(FORGET_SECONDS / lookSeconds));

  const average = new Float64Array(bins);
  const db = new Float64Array(bins);
  // The averaged spectrum in dB at each of the last few looks; the line is read from their least.
  const history: Float64Array[] = Array.from({ length: floorLooks }, () => new Float64Array(bins));
  let frames = 0;
  let look = 0;
  let candidates: Candidate[] = [];

  function heightAt(k: number): number {
    const around: number[] = [];
    for (let j = k - REFERENCE_BINS; j <= k + REFERENCE_BINS; j++) {
      if (Math.abs(j - k) <= SKIRT_BINS || j < 0 || j >= bins) continue;
      around.push(db[j] as number);
    }
    return (db[k] as number) - median(around);
  }

  /** A note shows its overtones (or is itself an overtone of a lower peak); a loop's line stands alone. */
  function looksLikeNote(k: number, height: number): boolean {
    // Overtones above, the note below (the line may be the second or third harmonic), and the third
    // harmonic seen from the second.
    for (const ratio of [2, 3, 1 / 2, 1 / 3, 3 / 2, 2 / 3]) {
      const j = Math.round(k * ratio);
      if (j < REFERENCE_BINS + 1 || j >= bins - REFERENCE_BINS - 1) continue;
      let best = -Infinity;
      for (let d = -1; d <= 1; d++) best = Math.max(best, heightAt(j + d));
      if (best >= height - OVERTONE_MARGIN_DB && best >= followDb) return true;
    }
    return false;
  }

  /** Spread of the line's power over its mean, over the frames kept: about 1 for filtered noise, near 0 for a steady tone. */
  function flicker(raw: number[]): number {
    if (raw.length < RAW_FRAMES / 2) return 0;
    let mean = 0;
    for (const v of raw) mean += v;
    mean /= raw.length;
    let varSum = 0;
    for (const v of raw) varSum += (v - mean) ** 2;
    return mean > 0 ? Math.sqrt(varSum / raw.length) / mean : 0;
  }

  function lookNow(): EarlyWarning | null {
    // Nothing is followed until the averaged spectrum has settled, so its filling up is never read as a climb.
    if (frames * dt < SETTLE_SECONDS) return null;
    const slot = history[look % floorLooks] as Float64Array;
    for (let k = 0; k < bins; k++) slot[k] = 10 * Math.log10((average[k] as number) + 1e-20);
    const filled = Math.min(look, floorLooks);
    for (let k = 0; k < bins; k++) {
      let least = Infinity;
      for (let j = 0; j < filled; j++) least = Math.min(least, (history[j] as Float64Array)[k] as number);
      db[k] = least;
    }
    const found: { bin: number; height: number }[] = [];
    for (let k = lo; k <= hi; k++) {
      const v = db[k] as number;
      if (v < (db[k - 1] as number) || v < (db[k + 1] as number)) continue;
      const h = heightAt(k);
      if (h >= followDb) found.push({ bin: k, height: h });
    }
    for (const f of found) {
      const c = candidates.find((x) => Math.abs(x.bin - f.bin) <= MATCH_BINS);
      if (c) {
        if (c.lastLook === look) {
          if (f.height > (c.heights[c.heights.length - 1] as number)) c.heights[c.heights.length - 1] = f.height;
          continue;
        }
        c.bin = f.bin;
        c.heights.push(f.height);
        if (c.heights.length > climbLooks * 2) c.heights.shift();
        c.lastLook = look;
      } else {
        candidates.push({ bin: f.bin, heights: [f.height], firstLook: look, lastLook: look, raw: [] });
      }
    }
    candidates = candidates.filter((c) => look - c.lastLook <= forgetLooks);
    let best: EarlyWarning | null = null;
    for (const c of candidates) {
      // It must have been seen at every look of the climb window, holding one pitch all the way.
      if (c.lastLook !== look || look - c.firstLook < holdLooks || c.heights.length < climbLooks) continue;
      const recent = c.heights.slice(-climbLooks);
      const height = recent[recent.length - 1] as number;
      if (height < warnDb) continue;
      const { slope, r2 } = slopeFit(recent, lookSeconds);
      if (slope < minClimb || slope > maxClimb || r2 < minFit) continue;
      if (looksLikeNote(c.bin, height)) continue;
      if (flicker(c.raw) < MIN_FLICKER) continue;
      if (best === null || height > best.heightDb) best = { frequency: c.bin * binHz, heightDb: height, climbDbPerSecond: slope };
    }
    return best;
  }

  let last: EarlyWarning | null = null;
  return {
    update(power) {
      if (power.length !== bins) throw new RangeError(`expected ${bins} bins`);
      const a = frames === 0 ? 0 : alpha;
      for (let k = 0; k < bins; k++) average[k] = a * (average[k] as number) + (1 - a) * (power[k] as number);
      frames++;
      for (const c of candidates) {
        const k = Math.round(c.bin);
        c.raw.push(Math.max(power[k - 1] as number, power[k] as number, power[k + 1] as number));
        if (c.raw.length > RAW_FRAMES) c.raw.shift();
      }
      if (frames % lookFrames === 0) {
        look++;
        last = lookNow();
      }
      return last;
    },
    reset() {
      average.fill(0);
      for (const h of history) h.fill(0);
      frames = 0;
      look = 0;
      candidates = [];
      last = null;
    },
  };
}
