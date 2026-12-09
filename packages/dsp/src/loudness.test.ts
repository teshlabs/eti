import { describe, expect, it } from "vitest";
import { cascadeResponseDb } from "./biquad";
import { kWeightingSections } from "./k-weighting";
import { createLoudnessMeter } from "./loudness";
import { sine } from "./testing";

describe("K-weighting", () => {
  it("equals the BS.1770 published coefficients at 48 kHz", () => {
    const [shelf, highpass] = kWeightingSections(48000);
    expect(shelf?.b0).toBeCloseTo(1.53512485958697, 9);
    expect(shelf?.b1).toBeCloseTo(-2.69169618940638, 9);
    expect(shelf?.b2).toBeCloseTo(1.19839281085285, 9);
    expect(shelf?.a1).toBeCloseTo(-1.69065929318241, 9);
    expect(shelf?.a2).toBeCloseTo(0.73248077421585, 9);
    expect(highpass?.a1).toBeCloseTo(-1.99004745483398, 9);
    expect(highpass?.a2).toBeCloseTo(0.99007225036621, 9);
  });

  it("has about +0.7 dB of gain at 997 Hz, falls away below 100 Hz and rises about 4 dB at high frequencies", () => {
    const sections = kWeightingSections(48000);
    expect(cascadeResponseDb(sections, 997, 48000)).toBeCloseTo(0.691, 1);
    expect(cascadeResponseDb(sections, 30, 48000)).toBeLessThan(-3);
    expect(cascadeResponseDb(sections, 10000, 48000)).toBeGreaterThan(3.5);
  });
});

describe("loudness meter", () => {
  const SR = 48000;

  it("reads a full-scale 997 Hz sine as -3.01 LUFS", () => {
    const meter = createLoudnessMeter(SR);
    meter.push(sine({ sampleRate: SR, durationSeconds: 4, frequency: 997 }));
    expect(meter.momentaryLufs()).toBeCloseTo(-3.01, 1);
    expect(meter.shortTermLufs()).toBeCloseTo(-3.01, 1);
  });

  it("reads a 997 Hz sine at -23 dBFS peak as -26.0 LUFS", () => {
    const meter = createLoudnessMeter(SR);
    meter.push(sine({ sampleRate: SR, durationSeconds: 4, frequency: 997, amplitude: Math.pow(10, -23 / 20) }));
    expect(meter.momentaryLufs()).toBeCloseTo(-26.01, 1);
  });

  it("is 6 dB lower for half the amplitude", () => {
    const full = createLoudnessMeter(SR);
    const half = createLoudnessMeter(SR);
    full.push(sine({ sampleRate: SR, durationSeconds: 1, frequency: 1000 }));
    half.push(sine({ sampleRate: SR, durationSeconds: 1, frequency: 1000, amplitude: 0.5 }));
    expect(full.momentaryLufs() - half.momentaryLufs()).toBeCloseTo(6.02, 1);
  });

  it("hears a 50 Hz tone much quieter than a 1 kHz tone of equal level", () => {
    const low = createLoudnessMeter(SR);
    const mid = createLoudnessMeter(SR);
    low.push(sine({ sampleRate: SR, durationSeconds: 1, frequency: 50 }));
    mid.push(sine({ sampleRate: SR, durationSeconds: 1, frequency: 1000 }));
    expect(mid.momentaryLufs() - low.momentaryLufs()).toBeGreaterThan(2);
  });

  it("momentary follows a change within 400 ms while short-term averages over 3 s", () => {
    const meter = createLoudnessMeter(SR);
    meter.push(sine({ sampleRate: SR, durationSeconds: 3, frequency: 1000, amplitude: 0.01 }));
    meter.push(sine({ sampleRate: SR, durationSeconds: 0.4, frequency: 1000, amplitude: 0.5 }));
    expect(meter.momentaryLufs()).toBeGreaterThan(-12);
    // The loud part fills 4 of the 30 blocks in the 3 s window, so short-term sits
    // 10 log10(4 / 30) = 8.75 dB under momentary, plus a hair from the quiet part.
    expect(meter.momentaryLufs() - meter.shortTermLufs()).toBeCloseTo(8.75, 0);
  });

  it("gives the same result however the input is cut into blocks", () => {
    const x = sine({ sampleRate: SR, durationSeconds: 1, frequency: 700, amplitude: 0.3 });
    const whole = createLoudnessMeter(SR);
    whole.push(x);
    const cut = createLoudnessMeter(SR);
    for (let i = 0; i < x.length; i += 241) cut.push(x.subarray(i, i + 241));
    expect(cut.momentaryLufs()).toBeCloseTo(whole.momentaryLufs(), 9);
  });

  it("is negative infinity for silence and before the first 100 ms", () => {
    const meter = createLoudnessMeter(SR);
    expect(meter.momentaryLufs()).toBe(Number.NEGATIVE_INFINITY);
    meter.push(new Float32Array(SR));
    expect(meter.momentaryLufs()).toBe(Number.NEGATIVE_INFINITY);
  });
});
