/**
 * Narrow lines in the room's spectrum, followed over time, each described by a fixed set of numbers: how
 * tall it stands over the spectrum around it, how it has climbed, how straight, how it flickers, whether
 * it has overtones, how busy the spectrum is around it. A loop getting close to ringing shows as one of
 * these lines; so does a held note. The early warning (early.ts) scores the numbers with a small model
 * trained on simulated loops, and the same code makes that model's training data, so the two never differ.
 */

export interface LineWatcherOptions {
  sampleRate: number;
  fftSize: number;
  /** Seconds between calls to update. */
  frameIntervalSeconds: number;
  lowHz?: number;
  highHz?: number;
}

/** The numbers that describe one line at one look, in this order. */
export const LINE_FEATURES = [
  "heightDb",
  "slope1",
  "slope2",
  "slope3",
  "fit1",
  "fit2",
  "fit3",
  "rise3",
  "flicker",
  "overtoneDb",
  "octavesFrom1k",
  "crowd",
  "broadbandRise3",
  "ageSeconds",
  "rawSlope1",
  "rawOverFloorDb",
] as const;

export interface Line {
  frequency: number;
  features: Float64Array;
}

export interface LineWatcher {
  /** Feed one power spectrum. Returns the lines described at this look, or null between looks. */
  update(power: Float64Array): Line[] | null;
  reset(): void;
}

const AVERAGE_SECONDS = 1;
const LOOK_SECONDS = 0.25;
const FLOOR_SECONDS = 1;
const FOLLOW_DB = 6;
const REFERENCE_BINS = 24;
const SKIRT_BINS = 3;
const MATCH_BINS = 1.5;
const FORGET_SECONDS = 1;
const HISTORY_SECONDS = 3;
const RAW_SECONDS = 2;
const SETTLE_SECONDS = 3;

function median(values: number[]): number {
  const s = values.slice().sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? (s[m] as number) : ((s[m - 1] as number) + (s[m] as number)) / 2;
}

/** Slope (per second) and R squared of the last n values, spaced dt apart. */
function fit(ys: number[], n: number, dt: number): { slope: number; r2: number } {
  const v = ys.slice(-n);
  if (v.length < 3) return { slope: 0, r2: 0 };
  const mx = (v.length - 1) / 2;
  let my = 0;
  for (const y of v) my += y;
  my /= v.length;
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  for (let i = 0; i < v.length; i++) {
    const dx = i - mx;
    const dy = (v[i] as number) - my;
    sxy += dx * dy;
    sxx += dx * dx;
    syy += dy * dy;
  }
  return { slope: sxx > 0 ? sxy / sxx / dt : 0, r2: syy > 1e-12 ? (sxy * sxy) / (sxx * syy) : 0 };
}

interface Followed {
  bin: number;
  heights: number[];
  firstLook: number;
  lastLook: number;
  raw: number[];
}

export function createLineWatcher(options: LineWatcherOptions): LineWatcher {
  const { sampleRate, fftSize, frameIntervalSeconds: dt } = options;
  if (!(dt > 0) || !(sampleRate > 0) || !(fftSize > 0)) throw new RangeError("sampleRate, fftSize and frameIntervalSeconds must be positive");
  const binHz = sampleRate / fftSize;
  const bins = fftSize / 2 + 1;
  const alpha = Math.exp(-dt / AVERAGE_SECONDS);
  const lookFrames = Math.max(1, Math.round(LOOK_SECONDS / dt));
  const lookDt = lookFrames * dt;
  const lo = Math.max(REFERENCE_BINS + 1, Math.floor((options.lowHz ?? 150) / binHz));
  const hi = Math.min(bins - REFERENCE_BINS - 2, Math.ceil((options.highHz ?? 8000) / binHz));
  const floorLooks = Math.max(1, Math.round(FLOOR_SECONDS / lookDt));
  const historyLooks = Math.round(HISTORY_SECONDS / lookDt) + 1;
  const forgetLooks = Math.max(1, Math.round(FORGET_SECONDS / lookDt));
  const rawFrames = Math.round(RAW_SECONDS / dt);
  const oneSecondLooks = Math.round(1 / lookDt) + 1;
  const twoSecondLooks = Math.round(2 / lookDt) + 1;

  const average = new Float64Array(bins);
  const db = new Float64Array(bins);
  const history: Float64Array[] = Array.from({ length: floorLooks }, () => new Float64Array(bins));
  const broadband: number[] = [];
  let frames = 0;
  let look = 0;
  let followed: Followed[] = [];

  function heightAt(k: number): number {
    const around: number[] = [];
    for (let j = k - REFERENCE_BINS; j <= k + REFERENCE_BINS; j++) {
      if (Math.abs(j - k) <= SKIRT_BINS || j < 0 || j >= bins) continue;
      around.push(db[j] as number);
    }
    return (db[k] as number) - median(around);
  }

  /** The tallest overtone (or note below) of a line, against the line's own height. A pure line scores low. */
  function overtone(k: number, height: number): number {
    let best = -40;
    for (const ratio of [2, 3, 1 / 2, 1 / 3, 3 / 2, 2 / 3]) {
      const j = Math.round(k * ratio);
      if (j < REFERENCE_BINS + 1 || j >= bins - REFERENCE_BINS - 1) continue;
      for (let d = -1; d <= 1; d++) best = Math.max(best, heightAt(j + d) - height);
    }
    return Math.max(-40, Math.min(10, best));
  }

  function describe(c: Followed, crowd: number): Line {
    const h = c.heights;
    const height = h[h.length - 1] as number;
    const f1 = fit(h, oneSecondLooks, lookDt);
    const f2 = fit(h, twoSecondLooks, lookDt);
    const f3 = fit(h, historyLooks, lookDt);
    let mean = 0;
    for (const v of c.raw) mean += v;
    mean /= Math.max(1, c.raw.length);
    let varSum = 0;
    for (const v of c.raw) varSum += (v - mean) ** 2;
    const flicker = mean > 0 ? Math.sqrt(varSum / Math.max(1, c.raw.length)) / mean : 0;
    const rawDb = c.raw.slice(-Math.round(1 / dt)).map((v) => 10 * Math.log10(v + 1e-20));
    const rawSlope = fit(rawDb, rawDb.length, dt).slope;
    const k = Math.round(c.bin);
    const features = new Float64Array([
      height,
      f1.slope,
      f2.slope,
      f3.slope,
      f1.r2,
      f2.r2,
      f3.r2,
      height - (h[Math.max(0, h.length - historyLooks)] as number),
      flicker,
      overtone(k, height),
      Math.log2((c.bin * binHz) / 1000),
      crowd,
      broadband.length >= historyLooks ? (broadband[broadband.length - 1] as number) - (broadband[broadband.length - historyLooks] as number) : 0,
      Math.min(30, (look - c.firstLook) * lookDt),
      rawSlope,
      10 * Math.log10(mean + 1e-20) - (db[k] as number),
    ]);
    return { frequency: c.bin * binHz, features };
  }

  function lookNow(): Line[] {
    const slot = history[look % floorLooks] as Float64Array;
    for (let k = 0; k < bins; k++) slot[k] = 10 * Math.log10((average[k] as number) + 1e-20);
    const filled = Math.min(look, floorLooks);
    let sum = 0;
    for (let k = 0; k < bins; k++) {
      let least = Infinity;
      for (let j = 0; j < filled; j++) least = Math.min(least, (history[j] as Float64Array)[k] as number);
      db[k] = least;
      if (k >= lo && k <= hi) sum += slot[k] as number;
    }
    broadband.push(sum / (hi - lo + 1));
    if (broadband.length > historyLooks) broadband.shift();
    if (frames * dt < SETTLE_SECONDS) return [];
    const found: { bin: number; height: number }[] = [];
    for (let k = lo; k <= hi; k++) {
      const v = db[k] as number;
      if (v < (db[k - 1] as number) || v < (db[k + 1] as number)) continue;
      const h = heightAt(k);
      if (h >= FOLLOW_DB) found.push({ bin: k, height: h });
    }
    for (const f of found) {
      const c = followed.find((x) => Math.abs(x.bin - f.bin) <= MATCH_BINS);
      if (c) {
        if (c.lastLook === look) {
          if (f.height > (c.heights[c.heights.length - 1] as number)) c.heights[c.heights.length - 1] = f.height;
          continue;
        }
        c.bin = f.bin;
        c.heights.push(f.height);
        if (c.heights.length > historyLooks) c.heights.shift();
        c.lastLook = look;
      } else {
        followed.push({ bin: f.bin, heights: [f.height], firstLook: look, lastLook: look, raw: [] });
      }
    }
    followed = followed.filter((c) => look - c.lastLook <= forgetLooks);
    const now = followed.filter((c) => c.lastLook === look && c.heights.length >= historyLooks);
    return now.map((c) => {
      const height = c.heights[c.heights.length - 1] as number;
      const crowd = now.filter((o) => o !== c && (o.heights[o.heights.length - 1] as number) >= height - 6).length;
      return describe(c, crowd);
    });
  }

  return {
    update(power) {
      if (power.length !== bins) throw new RangeError(`expected ${bins} bins`);
      const a = frames === 0 ? 0 : alpha;
      for (let k = 0; k < bins; k++) average[k] = a * (average[k] as number) + (1 - a) * (power[k] as number);
      frames++;
      for (const c of followed) {
        const k = Math.round(c.bin);
        c.raw.push(Math.max(power[k - 1] as number, power[k] as number, power[k + 1] as number));
        if (c.raw.length > rawFrames) c.raw.shift();
      }
      if (frames % lookFrames !== 0) return null;
      look++;
      return lookNow();
    },
    reset() {
      average.fill(0);
      for (const h of history) h.fill(0);
      broadband.length = 0;
      frames = 0;
      look = 0;
      followed = [];
    },
  };
}

/**
 * A small model over a line's numbers: one hidden layer, then the chance that the line is a loop within
 * reach of ringing. Weights come from training/scripts/train_feedback.py.
 */
export interface LineModel {
  mean: number[];
  scale: number[];
  hidden: { weights: number[][]; bias: number[] };
  out: { weights: number[]; bias: number };
  /** The score that warns, chosen on the training rooms for about one false warning an hour or fewer. */
  threshold: number;
}

export function scoreLine(model: LineModel, features: Float64Array): number {
  const x = Array.from(features, (v, i) => (v - (model.mean[i] as number)) / (model.scale[i] as number));
  let z = model.out.bias;
  model.hidden.weights.forEach((row, j) => {
    let a = model.hidden.bias[j] as number;
    for (let i = 0; i < x.length; i++) a += (row[i] as number) * (x[i] as number);
    z += (model.out.weights[j] as number) * Math.max(0, a);
  });
  return 1 / (1 + Math.exp(-z));
}
