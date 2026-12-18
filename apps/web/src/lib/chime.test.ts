import { describe, expect, it } from "vitest";
import { CHIME_SECONDS, chimeSamples } from "./chime";

// Level of one frequency in a stretch of the signal (Goertzel), in dB relative to full scale.
function levelAt(x: Float32Array, rate: number, freq: number, from: number, to: number): number {
  const w = (2 * Math.PI * freq) / rate;
  const c = 2 * Math.cos(w);
  let s1 = 0;
  let s2 = 0;
  for (let i = from; i < to; i++) {
    const s0 = (x[i] ?? 0) + c * s1 - s2;
    s2 = s1;
    s1 = s0;
  }
  const power = s1 * s1 + s2 * s2 - c * s1 * s2;
  const amplitude = (2 * Math.sqrt(Math.max(power, 0))) / (to - from);
  return 20 * Math.log10(amplitude + 1e-12);
}

describe("the web chime", () => {
  for (const rate of [44100, 48000]) {
    it(`lasts ${CHIME_SECONDS} s and peaks at -14 dBFS at ${rate} Hz`, () => {
      const x = chimeSamples(rate);
      expect(x.length).toBe(Math.round(CHIME_SECONDS * rate));
      let peak = 0;
      for (const s of x) peak = Math.max(peak, Math.abs(s));
      expect(20 * Math.log10(peak)).toBeCloseTo(-14, 2);
    });
  }

  it("starts without a click and ends in silence", () => {
    const x = chimeSamples(48000);
    expect(Math.abs(x[0] ?? 1)).toBeLessThan(1e-6);
    expect(Math.abs(x[x.length - 1] ?? 1)).toBeLessThan(1e-6);
  });

  it("plays G5 first and adds C6 after 160 ms", () => {
    const rate = 48000;
    const x = chimeSamples(rate);
    const early = [0, Math.round(0.15 * rate)] as const;
    const late = [Math.round(0.2 * rate), Math.round(0.5 * rate)] as const;
    // Before C6 starts, G5 dominates it and an unrelated pitch alike.
    expect(levelAt(x, rate, 784, ...early) - levelAt(x, rate, 1046.5, ...early)).toBeGreaterThan(20);
    expect(levelAt(x, rate, 784, ...early) - levelAt(x, rate, 600, ...early)).toBeGreaterThan(20);
    // Once C6 is in, both notes are strong and the unrelated pitch is not.
    expect(levelAt(x, rate, 1046.5, ...late) - levelAt(x, rate, 600, ...late)).toBeGreaterThan(20);
    expect(levelAt(x, rate, 784, ...late) - levelAt(x, rate, 600, ...late)).toBeGreaterThan(20);
  });
});
