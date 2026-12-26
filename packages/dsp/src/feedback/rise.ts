import { createSpectrumAnalyser } from "../spectrum";

/**
 * A ring confirmed by the way it grows. Once a loop's gain passes one at some pitch, that line grows by the
 * same number of decibels every second: a long, straight, steady rise of one narrow line, whatever the band
 * plays around it. A note does not do that; it starts at its level and then holds or fades, and a held
 * flute or organ note stands tall but does not climb in a straight line for two seconds.
 *
 * So a line rings when, at one pitch (allowing one bin of drift), for RUN_SECONDS on end, its level over the
 * last FIT_SECONDS fits a straight line almost perfectly (R squared at least MIN_FIT), climbs at least
 * MIN_RISE_DB over that window and MIN_SLOPE dB per second, and stands at least MIN_PROMINENCE_DB over the
 * spectrum around it, between 150 Hz and 5 kHz. Spectra are 0.68 s long, fine enough (1.5 Hz) to resolve the narrow line.
 *
 * Chosen on 198 simulated loops in six rooms (speech, singing, pad, piano, organ and silence over the loop,
 * fast and slow fader pushes, and seven sources held at 6, 3 and 1.5 dB under the limit), and checked on 198
 * more in six rooms drawn at random: it caught 70 of 71 rings, a median 0.6 s after the ring became plain,
 * and called one of 126 safe loops (one held 1.5 dB from the limit). The tracker alone, on the same loops:
 * 68 caught, 2.0 s after, 18 false calls (training/feedback early search, Dec 24 2026). In the app, with the
 * strict hold, the bending sign and the pace check below, on all 396 loops: 131 of 138 rings caught, a median
 * 0.7 s after they became plain and 37 before, and 6 of 252 safe loops called (four a steady test tone).
 */

export interface RiseWatcherOptions {
  sampleRate: number;
  lowHz?: number;
  highHz?: number;
  /** Given each look's power spectrum (mean square per bin), with its bin count and rate, for another watcher to read. */
  onSpectrum?: (power: Float64Array) => void;
}

export interface RiseAlarm {
  frequency: number;
  /** The line's average climb over the fit window, dB per second (a bending ring climbs faster at its newest end). */
  slopeDbPerSecond: number;
  /** The line's level in this look's spectrum, dB (power per bin, full scale 0). */
  levelDb: number;
}

export interface RiseWatcher {
  /** Feed mono samples. Returns the first ringing line found by this block, or null. */
  push(block: Float32Array): RiseAlarm | null;
  reset(): void;
}

export const RISE_HOP_SECONDS = 0.1;
export const FIT_SECONDS = 2;
export const RUN_SECONDS = 0.6;
export const MIN_SLOPE = 0.5;
export const MIN_FIT = 0.97;
export const MIN_RISE_DB = 3;
export const MIN_PROMINENCE_DB = 6;
/**
 * The second sign, for a ring that starts slowly. When a fader is still going up, the loop's gain past one
 * grows as it goes, so the line climbs on an upward bend, not a straight line, and the straight fit misses it
 * for a second or two. So a line also rings when, over the same FIT_SECONDS, a bending curve fits it almost
 * perfectly (R squared at least BEND_MIN_FIT), bends upward, climbs at least BEND_MIN_SLOPE dB per second at
 * its newest end and MIN_RISE_DB across the window, for RUN_SECONDS on end. Chosen on the 198 search loops,
 * where it called 6 rings sooner and no safe loop; on the 198 held-out loops it called 4 sooner, 2 of them
 * before they became plain, and no new safe loop. A straight one-second climb was tried as well and called
 * held notes on every setting, so it is not used.
 */
export const BEND_MIN_FIT = 0.98;
export const BEND_MIN_SLOPE = 2;
/**
 * The newer half of the window must climb at least this many times faster than the older half. A ring whose
 * loop gain is still rising speeds up; a swell that comes in from nothing and eases to its level also bends
 * upward at the moment it starts, but its newer half climbs no faster than its older half.
 */
export const BEND_SPEED_UP = 1.5;
/**
 * For the straight sign, the newer half of the window must climb at least this fraction as fast as the older
 * half. A loop past its limit keeps climbing at its pace; a held note that swells and eases to its level slows
 * down, and on a 2 s window its climb can still look straight. On the 198 search loops this cost nothing; on the
 * 198 held-out loops it took away the one safe loop the rule called and called one ring 0.4 s later.
 */
export const KEEPS_PACE = 0.6;
// 13 of every 4th bin, so about 49 bins of 1.5 Hz: the spectrum around a line, wide enough that the line itself does not set it.
const NEIGHBOURS = 13;
const DB_PER_NEPER = 10 / Math.LN10;

// The median around each line is read at every STEP-th bin and joined by straight lines: the spectrum's floor
// changes slowly with pitch, and this keeps the look cheap on a phone.
const STEP = 4;

function fftSizeFor(rate: number): number {
  // About 0.68 s, as a power of two: 8192 at 12 kHz.
  return 2 ** Math.round(Math.log2(0.68 * rate));
}

// The watched band stops at 5 kHz, so the sound is first brought down to about 12 kHz: the spectrum then
// has the same 1.5 Hz bins from a quarter of the work. 81 taps of a Hamming-windowed sinc cut at 5.5 kHz
// (at 48 kHz) fall about 50 dB by 7 kHz, so nothing from above folds into the band.
const TAPS = 81;

function lowPass(factor: number): Float64Array {
  const cutoff = 0.46 / factor;
  const h = new Float64Array(TAPS);
  const mid = (TAPS - 1) / 2;
  let sum = 0;
  for (let i = 0; i < TAPS; i++) {
    const n = i - mid;
    const sinc = n === 0 ? 2 * cutoff : Math.sin(2 * Math.PI * cutoff * n) / (Math.PI * n);
    h[i] = sinc * (0.54 - 0.46 * Math.cos((2 * Math.PI * i) / (TAPS - 1)));
    sum += h[i] as number;
  }
  for (let i = 0; i < TAPS; i++) h[i] = (h[i] as number) / sum;
  return h;
}

/** The median of each bin's NEIGHBOURS-wide neighbourhood, edges held at the nearest full window. */
export function runningMedian(x: Float64Array, width: number, out: Float64Array, sorted: Float64Array): void {
  const n = x.length;
  const half = width >> 1;
  if (n < width) {
    const all = Float64Array.from(x).sort();
    out.fill(all[n >> 1] as number);
    return;
  }
  let len = 0;
  for (let i = 0; i < width; i++) {
    const v = x[i] as number;
    let j = len++;
    while (j > 0 && (sorted[j - 1] as number) > v) {
      sorted[j] = sorted[j - 1] as number;
      j--;
    }
    sorted[j] = v;
  }
  let cur = 0;
  for (let c = 0; c < n; c++) {
    const start = Math.min(Math.max(0, c - half), n - width);
    if (start > cur) {
      // Slide the window one bin: take out the value that left, put in the one that came.
      const gone = x[cur] as number;
      let k = 0;
      while ((sorted[k] as number) !== gone) k++;
      for (; k < width - 1; k++) sorted[k] = sorted[k + 1] as number;
      const v = x[start + width - 1] as number;
      let j = width - 1;
      while (j > 0 && (sorted[j - 1] as number) > v) {
        sorted[j] = sorted[j - 1] as number;
        j--;
      }
      sorted[j] = v;
      cur = start;
    }
    out[c] = sorted[half] as number;
  }
}

/** The rate and window the rise watcher reads its spectra at, for a watcher fed from them. */
export function riseSpectrum(sampleRate: number): { sampleRate: number; fftSize: number } {
  const rate = sampleRate / Math.max(1, Math.floor(sampleRate / 12000));
  return { sampleRate: rate, fftSize: fftSizeFor(rate) };
}

export function createRiseWatcher(options: RiseWatcherOptions): RiseWatcher {
  if (!(options.sampleRate >= 8000)) throw new RangeError("sampleRate must be at least 8000");
  const factor = Math.max(1, Math.floor(options.sampleRate / 12000));
  const sampleRate = options.sampleRate / factor;
  const taps = lowPass(factor);
  // The last TAPS samples, written twice so the filter reads them in one straight run.
  const tail = new Float64Array(2 * TAPS);
  let tailAt = 0;
  let phase = 0;
  const fftSize = fftSizeFor(sampleRate);
  const hop = Math.round(RISE_HOP_SECONDS * sampleRate);
  const dt = hop / sampleRate;
  const binHz = sampleRate / fftSize;
  const lo = Math.ceil((options.lowHz ?? 150) / binHz);
  const hi = Math.min(Math.floor(fftSize * 0.42), Math.floor((options.highHz ?? 5000) / binHz));
  const bins = hi - lo;
  const win = Math.round(FIT_SECONDS / dt);
  const needRun = Math.round(RUN_SECONDS / dt);
  const spectrum = createSpectrumAnalyser(fftSize);

  const ring = new Float32Array(fftSize);
  const frame = new Float32Array(fftSize);
  const level = new Float64Array(bins);
  const around = new Float64Array(bins);
  const coarse = new Float64Array(Math.ceil(bins / STEP));
  const coarseAround = new Float64Array(coarse.length);
  const sorted = new Float64Array(NEIGHBOURS);
  // The last `win` levels of every bin, and their running sums for the straight-line fit.
  const history = new Float64Array(win * bins);
  const sy = new Float64Array(bins);
  const syy = new Float64Array(bins);
  const sty = new Float64Array(bins);
  const sttY = new Float64Array(bins);
  // Bit 1: the straight line fits; bit 2: the bending curve fits. Each keeps its own run of looks.
  const cand = new Uint8Array(bins);
  const run = new Int32Array(bins);
  const bendRun = new Int32Array(bins);
  // Window positions are 0 to win - 1, oldest first.
  const st = (win * (win - 1)) / 2;
  const stt = ((win - 1) * win * (2 * win - 1)) / 6;
  const vt = stt - (st * st) / win;
  // The bending curve on orthogonal pieces about the window's middle m: 1, (k - m) and (k - m)^2 - c, so each
  // piece's weight is one ratio of sums and the pieces add up to the fit.
  const m = (win - 1) / 2;
  let p2p2 = 0;
  let c2 = 0;
  for (let k = 0; k < win; k++) c2 += (k - m) ** 2 / win;
  for (let k = 0; k < win; k++) p2p2 += ((k - m) ** 2 - c2) ** 2;
  let write = 0;
  let filled = 0;
  let since = 0;
  let frames = 0;
  let slot = 0;

  function look(): RiseAlarm | null {
    frame.set(ring.subarray(write), 0);
    frame.set(ring.subarray(0, write), fftSize - write);
    const power = spectrum.analyse(frame);
    options.onSpectrum?.(power);
    // 10 log10 as one multiply on the natural log.
    for (let b = 0; b < bins; b++) level[b] = DB_PER_NEPER * Math.log((power[lo + b] as number) + 1e-30);
    for (let k = 0; k < coarse.length; k++) coarse[k] = level[k * STEP] as number;
    runningMedian(coarse, NEIGHBOURS, coarseAround, sorted);
    for (let b = 0; b < bins; b++) {
      const k = Math.min(coarse.length - 1, Math.floor(b / STEP));
      const frac = (b - k * STEP) / STEP;
      const next = coarseAround[Math.min(coarse.length - 1, k + 1)] as number;
      around[b] = k + 1 < coarse.length ? (coarseAround[k] as number) * (1 - frac) + next * frac : (coarseAround[k] as number);
    }
    const full = frames >= win;
    for (let b = 0; b < bins; b++) {
      const y = level[b] as number;
      const base = slot * bins + b;
      if (full) {
        const y0 = history[base] as number;
        const rest = (sy[b] as number) - y0;
        // Every value moves one place older, from k to k - 1: sum(k*k*y) loses 2 sum(k*y) and gains the sum of
        // the values that stay, and sum(k*y) loses that sum; the oldest, at place 0, added nothing to either.
        sttY[b] = (sttY[b] as number) - 2 * (sty[b] as number) + rest + (win - 1) * (win - 1) * y;
        sty[b] = (sty[b] as number) - rest + (win - 1) * y;
        sy[b] = (sy[b] as number) - y0 + y;
        syy[b] = (syy[b] as number) - y0 * y0 + y * y;
      } else {
        sty[b] = (sty[b] as number) + frames * y;
        sttY[b] = (sttY[b] as number) + frames * frames * y;
        sy[b] = (sy[b] as number) + y;
        syy[b] = (syy[b] as number) + y * y;
      }
      history[base] = y;
    }
    slot = (slot + 1) % win;
    frames++;
    if (frames < win) return null;
    // Rounding builds up in the running sums over hours; start them again from the history now and then.
    if (frames % 4000 === 0) refit();
    const minSlope = Math.max(MIN_SLOPE, MIN_RISE_DB / FIT_SECONDS);
    for (let b = 0; b < bins; b++) {
      // Most bins do not stand out at all; the fit is only worked out for those that do.
      if ((level[b] as number) - (around[b] as number) < MIN_PROMINENCE_DB) {
        cand[b] = 0;
        continue;
      }
      const cov = (sty[b] as number) - (st * (sy[b] as number)) / win;
      const slope = cov / vt / dt;
      const vy = (syy[b] as number) - ((sy[b] as number) ** 2) / win;
      if (vy <= 1e-9 || slope < MIN_RISE_DB / FIT_SECONDS) {
        cand[b] = 0;
        continue;
      }
      let c = slope >= minSlope && (cov * cov) / (vt * vy) >= MIN_FIT && halfClimbs(b, KEEPS_PACE) ? 1 : 0;
      // The straight piece's weight is a1 = cov / vt; the bend's is a2, from sum((k - m)^2 y).
      const a1 = cov / vt;
      const sum2 = (sttY[b] as number) - 2 * m * (sty[b] as number) + (m * m - c2) * (sy[b] as number);
      const a2 = sum2 / p2p2;
      if (a2 > 0 && (a1 + 2 * a2 * m) / dt >= BEND_MIN_SLOPE && (a1 * a1 * vt + a2 * a2 * p2p2) / vy >= BEND_MIN_FIT && halfClimbs(b, BEND_SPEED_UP)) c |= 2;
      cand[b] = c;
    }
    let best: RiseAlarm | null = null;
    for (let b = 0; b < bins; b++) {
      // The line may drift by one bin from look to look.
      const near = (cand[b] as number) | (b > 0 ? (cand[b - 1] as number) : 0) | (b + 1 < bins ? (cand[b + 1] as number) : 0);
      run[b] = near & 1 ? (run[b] as number) + 1 : 0;
      bendRun[b] = near & 2 ? (bendRun[b] as number) + 1 : 0;
      if (((run[b] as number) >= needRun || (bendRun[b] as number) >= needRun) && best === null) {
        const cov = (sty[b] as number) - (st * (sy[b] as number)) / win;
        best = { frequency: (lo + b) * binHz, slopeDbPerSecond: cov / vt / dt, levelDb: level[b] as number };
      }
    }
    return best;
  }

  /** Whether the newer half of bin b's window climbs, and at least `ratio` times as fast as the older half. */
  function halfClimbs(b: number, ratio: number): boolean {
    const half = win >> 1;
    const mid = (half - 1) / 2;
    let older = 0;
    let newer = 0;
    // Place k counts from the oldest, which sits at the slot about to be written.
    for (let k = 0; k < half; k++) {
      older += (k - mid) * (history[((slot + k) % win) * bins + b] as number);
      newer += (k - mid) * (history[((slot + win - half + k) % win) * bins + b] as number);
    }
    return newer > 0 && newer >= ratio * Math.max(0, older);
  }

  function refit(): void {
    for (let b = 0; b < bins; b++) {
      let a = 0, aa = 0, ta = 0, tta = 0;
      for (let k = 0; k < win; k++) {
        // Place k counts from the oldest, which sits at the slot about to be written.
        const y = history[((slot + k) % win) * bins + b] as number;
        a += y;
        aa += y * y;
        ta += k * y;
        tta += k * k * y;
      }
      sy[b] = a;
      syy[b] = aa;
      sty[b] = ta;
      sttY[b] = tta;
    }
  }

  return {
    push(block) {
      let alarm: RiseAlarm | null = null;
      for (let i = 0; i < block.length; i++) {
        const v = block[i] as number;
        tail[tailAt] = v;
        tail[tailAt + TAPS] = v;
        tailAt = (tailAt + 1) % TAPS;
        // Only every factor-th output of the filter is needed.
        if (++phase < factor) continue;
        phase = 0;
        let y = 0;
        for (let k = 0; k < TAPS; k++) y += (taps[k] as number) * (tail[tailAt + k] as number);
        ring[write] = y;
        write = (write + 1) % fftSize;
        if (filled < fftSize) filled++;
        since++;
        if (filled === fftSize && since >= hop) {
          since = 0;
          const a = look();
          if (a && !alarm) alarm = a;
        }
      }
      return alarm;
    },
    reset() {
      ring.fill(0);
      tail.fill(0);
      tailAt = phase = 0;
      history.fill(0);
      sy.fill(0);
      syy.fill(0);
      sty.fill(0);
      sttY.fill(0);
      run.fill(0);
      bendRun.fill(0);
      write = filled = since = frames = slot = 0;
    },
  };
}
