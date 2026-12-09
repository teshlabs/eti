import { describe, expect, it } from "vitest";
import { decayingImpulse, feedbackTone, pinkNoise, rms, sine } from "./signals";

const SR = 48000;

/** Power of one frequency by the Goertzel algorithm; independent of any FFT code. */
function goertzelPower(x: Float32Array, freq: number, sampleRate: number): number {
  const w = (2 * Math.PI * freq) / sampleRate;
  const coeff = 2 * Math.cos(w);
  let s1 = 0;
  let s2 = 0;
  for (let i = 0; i < x.length; i++) {
    const s0 = (x[i] ?? 0) + coeff * s1 - s2;
    s2 = s1;
    s1 = s0;
  }
  return s1 * s1 + s2 * s2 - coeff * s1 * s2;
}

/** Energy per octave: Goertzel power summed over bins on a fixed grid inside [lo, hi). */
function octaveEnergy(x: Float32Array, lo: number, hi: number): number {
  const binWidth = SR / x.length;
  let sum = 0;
  for (let f = Math.ceil(lo / binWidth) * binWidth; f < hi; f += binWidth) {
    sum += goertzelPower(x, f, SR);
  }
  return sum;
}

const db = (ratio: number): number => 10 * Math.log10(ratio);

describe("sine", () => {
  it("has the requested length", () => {
    expect(sine({ sampleRate: SR, durationSeconds: 0.5, frequency: 440 }).length).toBe(24000);
  });

  it("has RMS of amplitude over sqrt 2", () => {
    const x = sine({ sampleRate: SR, durationSeconds: 1, frequency: 1000, amplitude: 0.5 });
    expect(rms(x)).toBeCloseTo(0.5 / Math.SQRT2, 4);
  });

  it("puts its energy at the requested frequency", () => {
    const x = sine({ sampleRate: SR, durationSeconds: 1, frequency: 1000 });
    const at = goertzelPower(x, 1000, SR);
    const away = goertzelPower(x, 1500, SR);
    expect(db(at / away)).toBeGreaterThan(60);
  });

  it("honours the starting phase", () => {
    const x = sine({ sampleRate: SR, durationSeconds: 0.01, frequency: 100, phase: Math.PI / 2 });
    expect(x[0]).toBeCloseTo(1, 6);
  });

  it("rejects an invalid sample rate", () => {
    expect(() => sine({ sampleRate: 0, durationSeconds: 1, frequency: 100 })).toThrow(RangeError);
  });
});

describe("pinkNoise", () => {
  const x = pinkNoise({ sampleRate: SR, durationSeconds: 1, rms: 0.2 });

  it("hits the requested RMS", () => {
    expect(rms(x)).toBeCloseTo(0.2, 5);
  });

  it("is repeatable for the same seed and different for another", () => {
    const again = pinkNoise({ sampleRate: SR, durationSeconds: 1, rms: 0.2 });
    const other = pinkNoise({ sampleRate: SR, durationSeconds: 1, rms: 0.2, seed: 2 });
    expect(Array.from(again.slice(0, 50))).toEqual(Array.from(x.slice(0, 50)));
    expect(Array.from(other.slice(0, 50))).not.toEqual(Array.from(x.slice(0, 50)));
  });

  it("carries equal energy in every octave from 100 Hz to 6.4 kHz", () => {
    const octaves: number[] = [];
    for (let lo = 100; lo < 6400; lo *= 2) octaves.push(octaveEnergy(x, lo, lo * 2));
    const levels = octaves.map((e) => db(e));
    const spread = Math.max(...levels) - Math.min(...levels);
    // Equal-energy octaves are the definition of pink. 2 dB allows for the finite
    // sample and the filter's small ripple.
    expect(spread).toBeLessThan(2);
  });
});

describe("decayingImpulse", () => {
  it("has the unit impulse at sample 0", () => {
    const h = decayingImpulse({ sampleRate: SR, durationSeconds: 1, rt60Seconds: 0.5 });
    expect(h[0]).toBe(1);
  });

  it.each([0.4, 1.0, 1.8])("has a measured RT60 within 5%% of %s s", (rt60) => {
    const h = decayingImpulse({ sampleRate: SR, durationSeconds: rt60 * 1.5, rt60Seconds: rt60 });
    // Schroeder backward integration gives the energy decay curve of the response.
    const edc = new Float64Array(h.length);
    let acc = 0;
    for (let i = h.length - 1; i >= 0; i--) {
      acc += (h[i] ?? 0) ** 2;
      edc[i] = acc;
    }
    // Fit the slope between -5 dB and -25 dB and extrapolate to -60 dB (the T20 method).
    const total = edc[0] ?? 1;
    let i5 = -1;
    let i25 = -1;
    for (let i = 0; i < edc.length; i++) {
      const level = db((edc[i] ?? 0) / total);
      if (i5 < 0 && level <= -5) i5 = i;
      if (i25 < 0 && level <= -25) {
        i25 = i;
        break;
      }
    }
    const slopeDbPerSecond =
      (db((edc[i25] ?? 1) / total) - db((edc[i5] ?? 1) / total)) / ((i25 - i5) / SR);
    const measured = -60 / slopeDbPerSecond;
    expect(Math.abs(measured - rt60) / rt60).toBeLessThan(0.05);
  });

  it("rejects a non-positive RT60", () => {
    expect(() => decayingImpulse({ sampleRate: SR, durationSeconds: 1, rt60Seconds: 0 })).toThrow(
      RangeError,
    );
  });
});

describe("feedbackTone", () => {
  it.each([6, 20])("grows at %s dB per second", (growth) => {
    const x = feedbackTone({
      sampleRate: SR,
      durationSeconds: 1,
      frequency: 1000,
      growthDbPerSecond: growth,
      startAmplitude: 0.01,
    });
    const windowSamples = SR / 10;
    const early = rms(x.slice(0, windowSamples));
    const late = rms(x.slice(x.length - windowSamples));
    // The two windows are 0.9 s apart.
    const measured = (20 * Math.log10(late / early)) / 0.9;
    expect(measured).toBeCloseTo(growth, 0);
  });

  it("holds at the ceiling once reached", () => {
    const x = feedbackTone({
      sampleRate: SR,
      durationSeconds: 2,
      frequency: 1000,
      growthDbPerSecond: 40,
      startAmplitude: 0.01,
      ceilingAmplitude: 0.5,
    });
    const peak = Math.max(...Array.from(x.slice(x.length - 4800), Math.abs));
    expect(peak).toBeLessThanOrEqual(0.5 + 1e-6);
    expect(peak).toBeGreaterThan(0.49);
  });

  it("stays at its frequency", () => {
    const x = feedbackTone({ sampleRate: SR, durationSeconds: 1, frequency: 2000, growthDbPerSecond: 10 });
    expect(db(goertzelPower(x, 2000, SR) / goertzelPower(x, 3000, SR))).toBeGreaterThan(30);
  });
});
