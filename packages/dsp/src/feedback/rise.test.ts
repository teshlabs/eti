import { describe, expect, it } from "vitest";
import { createRiseWatcher, runningMedian } from "./rise";

const SR = 48000;
// The straight fit alone first calls the bending test ring at 5.3 s; with the bending sign it is 4.3 s.
const BENT_CALL_BY = 4.8;

function noise(n: number, amp: number, seed = 1): Float32Array {
  let s = seed;
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    s = (s * 1103515245 + 12345) % 2147483648;
    out[i] = amp * (s / 1073741824 - 1);
  }
  return out;
}

/** Noise with a sine whose level in dB follows levelDb(t). */
function scene(seconds: number, hz: number, levelDb: (t: number) => number, noiseAmp = 0.01): Float32Array {
  const n = Math.round(seconds * SR);
  const x = noise(n, noiseAmp);
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    x[i] = (x[i] as number) + 10 ** (levelDb(t) / 20) * Math.sin(2 * Math.PI * hz * t);
  }
  return x;
}

/** Feeds the signal in 20 ms blocks, as the app does, and gives the first alarm and its time. */
function firstAlarm(x: Float32Array): { t: number; frequency: number; slope: number } | null {
  const w = createRiseWatcher({ sampleRate: SR });
  const block = 960;
  for (let i = 0; i < x.length; i += block) {
    const a = w.push(x.subarray(i, Math.min(x.length, i + block)));
    if (a) return { t: (i + block) / SR, frequency: a.frequency, slope: a.slopeDbPerSecond };
  }
  return null;
}

describe("rise watcher", () => {
  it("calls a line that climbs 6 dB a second, at its pitch and climb", () => {
    // The loop starts to grow at 2 s from -50 dB; the band noise sits near -46 dB per sample.
    const x = scene(10, 1000, (t) => (t < 2 ? -50 : -50 + 6 * (t - 2)));
    const a = firstAlarm(x);
    expect(a).not.toBeNull();
    expect(Math.abs((a?.frequency ?? 0) - 1000)).toBeLessThan(3);
    // Called as the climb leaves the floor, so the average over the window is under the 6 dB a second climb.
    expect(a?.slope ?? 0).toBeGreaterThan(3);
    expect(a?.slope ?? 0).toBeLessThan(7);
    // Two seconds to fill the fit, 0.6 s on end, and the 0.68 s spectrum: about 3.3 s after it starts.
    expect(a?.t ?? 0).toBeLessThan(2 + 4.5);
  });

  it("calls a ring that starts slowly and bends upward, while the fader is still going up", () => {
    // Past the limit from 2 s, with the loop's gain still rising: the climb starts at nothing and speeds up.
    const x = scene(12, 1200, (t) => (t < 2 ? -50 : -50 + 1.5 * (t - 2) ** 2));
    const a = firstAlarm(x);
    expect(Math.abs((a?.frequency ?? 0) - 1200)).toBeLessThan(3);
    expect(a?.t ?? Infinity).toBeLessThan(BENT_CALL_BY);
  });

  it("never calls a swell that rises and then levels off", () => {
    // A held note that swells 20 dB, fast at first and then easing to its level, as a crescendo does.
    const x = scene(12, 800, (t) => (t < 2 ? -40 : -40 + 20 * (1 - Math.exp(-(t - 2) / 1.5))));
    expect(firstAlarm(x)).toBeNull();
  });

  it("never calls a steady tone, however tall", () => {
    expect(firstAlarm(scene(10, 1000, () => -10))).toBeNull();
  });

  it("never calls a note that comes in and holds", () => {
    // A note that swells over half a second and then holds, again and again at new pitches.
    const n = 12 * SR;
    const x = noise(n, 0.01);
    for (let i = 0; i < n; i++) {
      const t = i / SR;
      const k = Math.floor(t / 1.5);
      const hz = [440, 660, 550, 880, 495, 740, 990, 587][k % 8] as number;
      const age = t - k * 1.5;
      x[i] = (x[i] as number) + 0.3 * Math.min(1, age / 0.5) * Math.sin(2 * Math.PI * hz * t);
    }
    expect(firstAlarm(x)).toBeNull();
  });

  it("never calls noise alone", () => {
    expect(firstAlarm(noise(8 * SR, 0.2))).toBeNull();
  });

  it("does not call a climb too slow to be a loop past its limit", () => {
    // 0.3 dB a second: a fader drifting, 0.6 dB over the fit window.
    expect(firstAlarm(scene(10, 1000, (t) => -40 + 0.3 * t))).toBeNull();
  });

  it("starts clean after reset", () => {
    const w = createRiseWatcher({ sampleRate: SR });
    const x = scene(8, 1500, (t) => -50 + 6 * t);
    let seen = false;
    for (let i = 0; i < x.length; i += 960) seen = seen || w.push(x.subarray(i, i + 960)) !== null;
    expect(seen).toBe(true);
    w.reset();
    // Straight after a reset there is no history, so nothing can be called for the first two seconds.
    const quiet = scene(1.5, 1500, () => -10);
    for (let i = 0; i < quiet.length; i += 960) expect(w.push(quiet.subarray(i, i + 960))).toBeNull();
  });

  it("works at 44.1 kHz too", () => {
    const n = 10 * 44100;
    const x = noise(n, 0.01);
    for (let i = 0; i < n; i++) x[i] = (x[i] as number) + 10 ** ((i / 44100 < 2 ? -50 : -50 + 6 * (i / 44100 - 2)) / 20) * Math.sin((2 * Math.PI * 2000 * i) / 44100);
    const w = createRiseWatcher({ sampleRate: 44100 });
    let hit: number | null = null;
    for (let i = 0; i < n && hit === null; i += 882) hit = w.push(x.subarray(i, i + 882))?.frequency ?? null;
    expect(Math.abs((hit ?? 0) - 2000)).toBeLessThan(3);
  });

  it("keeps up with the phone: one second of sound in well under a tenth of a second", () => {
    const x = noise(10 * SR, 0.1);
    const w = createRiseWatcher({ sampleRate: SR });
    w.push(x.subarray(0, 3 * SR));
    const start = Date.now();
    for (let i = 3 * SR; i < x.length; i += 960) w.push(x.subarray(i, i + 960));
    const perSecond = (Date.now() - start) / 7;
    // This machine is several times slower than an S21 FE per core; 100 ms here is 10% of real time.
    expect(perSecond).toBeLessThan(100);
  });
});

describe("running median", () => {
  it("matches the median of each bin's neighbourhood", () => {
    const x = Float64Array.from(noise(300, 10, 7));
    const out = new Float64Array(300);
    runningMedian(x, 49, out, new Float64Array(49));
    for (const c of [0, 10, 24, 25, 150, 275, 276, 299]) {
      const start = Math.min(Math.max(0, c - 24), 300 - 49);
      const w = Array.from(x.subarray(start, start + 49)).sort((a, b) => a - b);
      expect(out[c]).toBe(w[24]);
    }
  });
});
