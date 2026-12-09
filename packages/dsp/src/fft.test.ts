import { describe, expect, it } from "vitest";
import { createFft, hannWindow, isPowerOfTwo } from "./fft";
import { createRng } from "./testing";

function naiveDft(re: Float64Array, im: Float64Array): [Float64Array, Float64Array] {
  const n = re.length;
  const outRe = new Float64Array(n);
  const outIm = new Float64Array(n);
  for (let k = 0; k < n; k++) {
    for (let t = 0; t < n; t++) {
      const angle = (-2 * Math.PI * k * t) / n;
      outRe[k] = (outRe[k] as number) + (re[t] as number) * Math.cos(angle) - (im[t] as number) * Math.sin(angle);
      outIm[k] = (outIm[k] as number) + (re[t] as number) * Math.sin(angle) + (im[t] as number) * Math.cos(angle);
    }
  }
  return [outRe, outIm];
}

describe("fft", () => {
  it.each([2, 8, 64])("matches a direct DFT at size %i", (n) => {
    const rng = createRng(n);
    const re = Float64Array.from({ length: n }, () => rng() - 0.5);
    const im = Float64Array.from({ length: n }, () => rng() - 0.5);
    const [wantRe, wantIm] = naiveDft(re, im);
    createFft(n).forward(re, im);
    for (let k = 0; k < n; k++) {
      expect(re[k]).toBeCloseTo(wantRe[k] as number, 9);
      expect(im[k]).toBeCloseTo(wantIm[k] as number, 9);
    }
  });

  it("puts a cosine on exactly one bin pair", () => {
    const n = 256;
    const re = Float64Array.from({ length: n }, (_, i) => Math.cos((2 * Math.PI * 10 * i) / n));
    const im = new Float64Array(n);
    createFft(n).forward(re, im);
    expect(re[10]).toBeCloseTo(n / 2, 9);
    expect(re[n - 10]).toBeCloseTo(n / 2, 9);
    expect(Math.abs(re[11] as number)).toBeLessThan(1e-9);
  });

  it("rejects sizes that are not powers of two", () => {
    expect(() => createFft(100)).toThrow(RangeError);
    expect(isPowerOfTwo(4096)).toBe(true);
    expect(isPowerOfTwo(0)).toBe(false);
  });

  it("rejects buffers of the wrong length", () => {
    expect(() => createFft(8).forward(new Float64Array(4), new Float64Array(4))).toThrow(RangeError);
  });
});

describe("hannWindow", () => {
  it("starts at zero, peaks at one in the middle and averages one half", () => {
    const w = hannWindow(1024);
    expect(w[0]).toBe(0);
    expect(w[512]).toBeCloseTo(1, 12);
    expect(w.reduce((a, b) => a + b, 0) / 1024).toBeCloseTo(0.5, 12);
  });
});
