import { describe, expect, it } from "vitest";
import { bandPowers, fractionalOctaveBands, minReliableHz, powerToDb } from "./bands";

describe("fractionalOctaveBands", () => {
  it("has a band centred on 1 kHz", () => {
    const bands = fractionalOctaveBands(3, 20, 20000);
    expect(bands.some((b) => Math.abs(b.centre - 1000) < 1e-9)).toBe(true);
  });

  it("spaces third-octave centres by 10^(1/10)", () => {
    const bands = fractionalOctaveBands(3, 100, 10000);
    for (let i = 1; i < bands.length; i++) {
      expect((bands[i]?.centre as number) / (bands[i - 1]?.centre as number)).toBeCloseTo(Math.pow(10, 0.1), 9);
    }
  });

  it("has adjacent bands that share an edge, with nothing missing or doubled", () => {
    for (const n of [3, 6] as const) {
      const bands = fractionalOctaveBands(n, 100, 10000);
      for (let i = 1; i < bands.length; i++) {
        expect((bands[i]?.low as number) / (bands[i - 1]?.high as number)).toBeCloseTo(1, 9);
      }
    }
  });

  it("has twice as many sixth-octave bands over the same range", () => {
    const thirds = fractionalOctaveBands(3, 100, 6400).length;
    const sixths = fractionalOctaveBands(6, 100, 6400).length;
    expect(sixths).toBeGreaterThanOrEqual(2 * thirds - 1);
    expect(sixths).toBeLessThanOrEqual(2 * thirds);
  });

  it("rejects an empty range", () => {
    expect(() => fractionalOctaveBands(3, 1000, 100)).toThrow(RangeError);
  });
});

describe("bandPowers", () => {
  it("keeps total power when the bands tile the spectrum", () => {
    // 1025 bins at 48 kHz: bin width 23.4375 Hz. Flat spectrum of 1 per bin.
    const spectrum = new Float64Array(1025).fill(1);
    const bands = fractionalOctaveBands(3, 200, 8000);
    const powers = bandPowers(spectrum, 48000, bands);
    const covered = ((bands.at(-1)?.high as number) - (bands[0]?.low as number)) / 23.4375;
    expect(powers.reduce((a, b) => a + b, 0)).toBeCloseTo(covered, 6);
  });

  it("shares a bin between bands in proportion to overlap", () => {
    const spectrum = new Float64Array(9);
    spectrum[4] = 8; // bin width 1 Hz at sampleRate 16: bin 4 covers 3.5 to 4.5 Hz
    const powers = bandPowers(spectrum, 16, [
      { centre: 3.75, low: 3, high: 4 },
      { centre: 4.25, low: 4, high: 5 },
    ]);
    expect(powers[0]).toBeCloseTo(4, 12);
    expect(powers[1]).toBeCloseTo(4, 12);
  });
});

describe("minReliableHz", () => {
  it("falls as the FFT grows", () => {
    expect(minReliableHz(16384, 48000, 3)).toBeLessThan(minReliableHz(4096, 48000, 3));
  });
});

describe("powerToDb", () => {
  it("is 0 dB at one and -inf at zero", () => {
    expect(powerToDb(1)).toBe(0);
    expect(powerToDb(0)).toBe(Number.NEGATIVE_INFINITY);
  });
});
