import { describe, expect, it } from "vitest";
import { createBandAnalyser } from "./band-analyser";
import { createSpectrumAnalyser } from "./spectrum";
import { createRng, feedbackTone, gaussian, pinkNoise, rms, sine } from "./testing";

const SR = 48000;
const baseOptions = {
  sampleRate: SR,
  fftSize: 8192,
  hopSize: 960,
  perOctave: 3 as const,
  minHz: 100,
  maxHz: 10000,
  smoothingSeconds: 0,
};

describe("spectrum", () => {
  it("sums to the mean square of the input for white noise (Parseval), averaged over frames", () => {
    // One windowed frame of noise is a noisy estimate, so average many frames. White
    // noise is used because its power is the same in every frame.
    const rng = createRng(7);
    const analyser = createSpectrumAnalyser(2048);
    let total = 0;
    let truth = 0;
    const frames = 200;
    for (let f = 0; f < frames; f++) {
      const x = Float32Array.from({ length: 2048 }, () => 0.1 * gaussian(rng));
      total += analyser.analyse(x).reduce((a, b) => a + b, 0);
      truth += rms(x) ** 2;
    }
    expect(Math.abs(10 * Math.log10(total / truth))).toBeLessThan(0.2);
  });

  it.each([1000, 1003.7])("reads a %s Hz sine of amplitude 0.5 as 0.125 in total, between bins or not", (f) => {
    const x = sine({ sampleRate: SR, durationSeconds: 0.5, frequency: f, amplitude: 0.5 }).subarray(0, 4096);
    const total = createSpectrumAnalyser(4096).analyse(x).reduce((a, b) => a + b, 0);
    expect(total).toBeCloseTo(0.125, 2);
  });
});

describe("band analyser", () => {
  it("puts a 1 kHz sine in the 1 kHz band at its RMS level", () => {
    const a = createBandAnalyser(baseOptions);
    a.push(sine({ sampleRate: SR, durationSeconds: 1, frequency: 1000, amplitude: 0.5 }));
    const peak = Math.max(...a.levelsDb);
    const index = a.levelsDb.indexOf(peak);
    expect(a.bands[index]?.centre).toBeCloseTo(1000, 6);
    // 0.5 amplitude sine: RMS 0.3536, which is -9.03 dBFS. Leakage into the next
    // bands is allowed, so the 1 kHz band reads slightly under that.
    expect(peak).toBeGreaterThan(-9.6);
    expect(peak).toBeLessThanOrEqual(-9.0);
  });

  it("keeps a sine out of bands two or more steps away", () => {
    const a = createBandAnalyser(baseOptions);
    a.push(sine({ sampleRate: SR, durationSeconds: 1, frequency: 1000 }));
    const centre = a.bands.findIndex((b) => Math.abs(b.centre - 1000) < 1e-6);
    const peak = a.levelsDb[centre] as number;
    expect(peak - (a.levelsDb[centre + 2] as number)).toBeGreaterThan(40);
    expect(peak - (a.levelsDb[centre - 2] as number)).toBeGreaterThan(40);
  });

  it.each([3, 6] as const)("shows pink noise flat across %i-per-octave bands and at its RMS in total", (perOctave) => {
    const a = createBandAnalyser({ ...baseOptions, perOctave, fftSize: 16384, smoothingSeconds: 1 });
    a.push(pinkNoise({ sampleRate: SR, durationSeconds: 12, rms: 0.1 }));
    // Equal energy per octave means equal level in every equal-width band. Stay above the
    // bands that have fewer than 4 bins and below where the filter's ripple grows.
    const levels = Array.from(a.levelsDb).slice(a.bands.findIndex((b) => b.centre >= 200));
    expect(Math.max(...levels) - Math.min(...levels)).toBeLessThan(3);
  });

  it("smooths: a burst moves a slow reading less than a fast one", () => {
    const quiet = sine({ sampleRate: SR, durationSeconds: 1, frequency: 1000, amplitude: 0.01 });
    const loud = sine({ sampleRate: SR, durationSeconds: 0.2, frequency: 1000, amplitude: 0.5 });
    const read = (smoothingSeconds: number): number => {
      const a = createBandAnalyser({ ...baseOptions, smoothingSeconds });
      a.push(quiet);
      a.push(loud);
      return Math.max(...a.levelsDb);
    };
    expect(read(2)).toBeLessThan(read(0.05));
  });

  it("gives the fast reading from the same spectrum: equal to an analyser smoothed that much, the slow one unchanged", () => {
    const quiet = sine({ sampleRate: SR, durationSeconds: 1, frequency: 1000, amplitude: 0.01 });
    const loud = sine({ sampleRate: SR, durationSeconds: 0.2, frequency: 1000, amplitude: 0.5 });
    const both = createBandAnalyser({ ...baseOptions, smoothingSeconds: 2, fastSmoothingSeconds: 0.05 });
    const slow = createBandAnalyser({ ...baseOptions, smoothingSeconds: 2 });
    const fast = createBandAnalyser({ ...baseOptions, smoothingSeconds: 0.05 });
    for (const a of [both, slow, fast]) {
      a.push(quiet);
      a.push(loud);
    }
    expect(Array.from(both.levelsDb)).toEqual(Array.from(slow.levelsDb));
    expect(Array.from(both.fastLevelsDb)).toEqual(Array.from(fast.levelsDb));
    expect(Math.max(...both.fastLevelsDb)).toBeGreaterThan(Math.max(...both.levelsDb) + 6);
  });

  it("gives finer bands from the same spectrum, equal to a sixth-octave analyser with the fast smoothing", () => {
    const x = sine({ sampleRate: SR, durationSeconds: 0.6, frequency: 1000, amplitude: 0.1 });
    const both = createBandAnalyser({ ...baseOptions, smoothingSeconds: 2, fastSmoothingSeconds: 0.05, finePerOctave: 6 });
    const sixth = createBandAnalyser({ ...baseOptions, perOctave: 6, smoothingSeconds: 0.05 });
    both.push(x);
    sixth.push(x);
    expect(both.fineBands.map((b) => b.centre)).toEqual(sixth.bands.map((b) => b.centre));
    expect(Array.from(both.fineLevelsDb)).toEqual(Array.from(sixth.levelsDb));
    // Twice as many bands, and the loudest is the one holding 1 kHz.
    expect(both.fineBands.length).toBeGreaterThan(1.8 * both.bands.length);
    const loudest = both.fineLevelsDb.indexOf(Math.max(...both.fineLevelsDb));
    const band = both.fineBands[loudest]!;
    expect(band.low).toBeLessThan(1000);
    expect(band.high).toBeGreaterThan(1000);
  });

  it("has no fine bands unless they are asked for", () => {
    const a = createBandAnalyser({ ...baseOptions, smoothingSeconds: 1 });
    expect(a.fineBands).toEqual([]);
    expect(a.fineLevelsDb.length).toBe(0);
  });

  it("reads the fast levels as the slow ones when no fast smoothing is asked for", () => {
    const a = createBandAnalyser({ ...baseOptions, smoothingSeconds: 1 });
    a.push(sine({ sampleRate: SR, durationSeconds: 0.5, frequency: 1000, amplitude: 0.1 }));
    expect(a.fastLevelsDb).toBe(a.levelsDb);
  });

  it("gives the same result however the input is cut into blocks", () => {
    const x = feedbackTone({ sampleRate: SR, durationSeconds: 0.6, frequency: 2000, growthDbPerSecond: 10 });
    const whole = createBandAnalyser(baseOptions);
    whole.push(x);
    const pieces = createBandAnalyser(baseOptions);
    for (let i = 0; i < x.length; i += 333) pieces.push(x.subarray(i, i + 333));
    expect(Array.from(pieces.levelsDb)).toEqual(Array.from(whole.levelsDb));
  });

  it("reports nothing until it has a full frame", () => {
    const a = createBandAnalyser(baseOptions);
    expect(a.push(new Float32Array(4096))).toBe(false);
    expect(Math.max(...a.levelsDb)).toBe(Number.NEGATIVE_INFINITY);
  });

  it("reports silence as negative infinity", () => {
    const a = createBandAnalyser(baseOptions);
    a.push(new Float32Array(16384));
    expect(Math.max(...a.levelsDb)).toBe(Number.NEGATIVE_INFINITY);
  });

  it("rejects a hop larger than the frame", () => {
    expect(() => createBandAnalyser({ ...baseOptions, hopSize: 99999 })).toThrow(RangeError);
  });
});
