import { describe, expect, it } from "vitest";
import { cents, envelopeShape, findOnsets, glideAfterStrike, onsetRhythm, pitchContour, spectralCentroid, spectralFlatness, talkingDrumScore, yinPitch } from "./instrument-physics";

const SR = 16000;

/** A decaying sine whose frequency moves linearly from f0 to f1 over `glideSeconds`, then holds. */
function strike(f0: number, f1: number, glideSeconds: number, seconds: number, decayPerSecond = 6): Float64Array {
  const out = new Float64Array(Math.round(seconds * SR));
  let phase = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / SR;
    const f = t >= glideSeconds ? f1 : f0 + ((f1 - f0) * t) / glideSeconds;
    phase += (2 * Math.PI * f) / SR;
    out[i] = Math.sin(phase) * Math.exp(-decayPerSecond * t);
  }
  return out;
}
let seed = 12345;
const noise = (): number => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 0x80000000 - 1;
};

describe("pitch", () => {
  it("finds the pitch of pure tones within half a percent", () => {
    for (const hz of [82.4, 110, 220, 440, 880]) {
      const s = strike(hz, hz, 0.01, 0.1, 0);
      const p = yinPitch(s, SR, 60, 1500);
      expect(p.hz, `${hz}`).not.toBeNull();
      expect(Math.abs((p.hz as number) / hz - 1)).toBeLessThan(0.005);
      expect(p.clarity).toBeGreaterThan(0.9);
    }
  });
  it("finds no pitch in noise", () => {
    const n = new Float64Array(1600).map(noise);
    expect(yinPitch(n, SR).hz).toBeNull();
  });
  it("measures cents", () => {
    expect(cents(440, 880)).toBeCloseTo(1200, 6);
    expect(cents(440, 440)).toBe(0);
  });
});

describe("talking drum cue", () => {
  it("scores a strike that glides up by an octave in 0.15 s as a talking drum", () => {
    const contour = pitchContour(strike(250, 500, 0.15, 0.5, 3), SR);
    expect(glideAfterStrike(contour)).toBeGreaterThan(500);
    expect(talkingDrumScore(contour)).toBeGreaterThan(0.8);
  });
  it("scores a glide down too", () => {
    expect(talkingDrumScore(pitchContour(strike(500, 300, 0.15, 0.5, 3), SR))).toBeGreaterThan(0.5);
  });
  it("scores a tom that holds its pitch at zero", () => {
    const contour = pitchContour(strike(150, 150, 0.01, 0.5, 6), SR);
    expect(Math.abs(glideAfterStrike(contour))).toBeLessThan(40);
    expect(talkingDrumScore(contour)).toBe(0);
  });
  it("scores a vibrato that returns to where it started at zero", () => {
    const s = new Float64Array(SR / 2);
    let phase = 0;
    for (let i = 0; i < s.length; i++) {
      const f = 300 * 2 ** ((200 * Math.sin((2 * Math.PI * 6 * i) / SR)) / 1200);
      phase += (2 * Math.PI * f) / SR;
      s[i] = Math.sin(phase);
    }
    expect(talkingDrumScore(pitchContour(s, SR))).toBe(0);
  });
  it("scores noise at zero", () => {
    expect(talkingDrumScore(pitchContour(new Float64Array(SR / 2).map(noise), SR))).toBe(0);
  });
});

describe("attack and decay", () => {
  it("tells a plucked note (fast attack) from a bowed swell (slow attack)", () => {
    const plucked = strike(220, 220, 0.01, 1, 4);
    const bowed = new Float64Array(SR).map((_, i) => Math.sin((2 * Math.PI * 220 * i) / SR) * Math.min(1, i / (0.3 * SR)) * Math.exp(-(Math.max(0, i / SR - 0.4)) * 4));
    expect(envelopeShape(plucked, SR).attackSeconds).toBeLessThan(0.03);
    expect(envelopeShape(bowed, SR).attackSeconds).toBeGreaterThan(0.2);
  });
  it("measures a decay time that matches the known rate", () => {
    // exp(-6 t) reaches 10 percent at ln(10)/6 = 0.384 s.
    const d = envelopeShape(strike(220, 220, 0.01, 1, 6), SR).decay20Seconds;
    expect(d).not.toBeNull();
    expect(d as number).toBeGreaterThan(0.33);
    expect(d as number).toBeLessThan(0.44);
  });
});

describe("spectral shape", () => {
  it("puts the centroid of a single bin at that bin", () => {
    const m = new Float64Array(100);
    m[20] = 1;
    expect(spectralCentroid(m, 50)).toBeCloseTo(1000, 6);
  });
  it("is near 0 for a tone and near 1 for flat noise", () => {
    const tone = new Float64Array(256);
    tone[30] = 1;
    expect(spectralFlatness(tone)).toBeLessThan(0.01);
    expect(spectralFlatness(new Float64Array(256).fill(1))).toBeGreaterThan(0.99);
  });
});

describe("onsets", () => {
  /** Short noise bursts every `period` seconds: a hat pattern, or a shaker when `length` is long and quiet between. */
  function bursts(period: number, length: number, seconds: number, jitter = 0): Float64Array {
    const out = new Float64Array(Math.round(seconds * SR)).map(() => noise() * 0.01);
    for (let t = 0.1; t < seconds - length; t += period + (jitter ? (noise() * jitter) : 0)) {
      const start = Math.round(t * SR);
      for (let i = 0; i < length * SR; i++) out[start + i] = (out[start + i] as number) + noise() * Math.exp((-i / SR) * 40);
    }
    return out;
  }
  it("finds the onsets of a steady pattern and calls it regular", () => {
    const on = findOnsets(bursts(0.25, 0.1, 4), SR);
    expect(on.length).toBeGreaterThanOrEqual(13);
    const r = onsetRhythm(on, 4);
    expect(r.rate).toBeGreaterThan(3);
    expect(r.regularity).toBeGreaterThan(0.85);
  });
  it("calls an irregular pattern less regular", () => {
    const steady = onsetRhythm(findOnsets(bursts(0.25, 0.1, 6), SR), 6).regularity;
    const loose = onsetRhythm(findOnsets(bursts(0.25, 0.1, 6, 0.3), SR), 6).regularity;
    expect(loose).toBeLessThan(steady);
  });
  it("finds nothing in silence", () => {
    expect(findOnsets(new Float64Array(SR), SR)).toEqual([]);
  });
});
