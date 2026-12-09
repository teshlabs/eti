import { describe, expect, it } from "vitest";
import { analyseProcessingTest, createProcessingTest } from "./processing-test";
import { createCascade, lowpassSection } from "../biquad";
import { createRng, gaussian } from "../testing";

const FS = 48000;
const test = createProcessingTest(FS);

/** What the phone's mic hears of the played signal: delayed, quieter and a little noisy. */
function heard(process: (x: Float32Array) => Float32Array = (x) => x, delaySeconds = 0.31, gain = 0.5): Float32Array {
  const rng = createRng(3);
  const delay = Math.round(delaySeconds * FS);
  const out = new Float32Array(delay + test.signal.length + FS);
  for (let i = 0; i < out.length; i++) out[i] = 0.0003 * gaussian(rng);
  const mid = process(test.signal);
  for (let i = 0; i < mid.length; i++) out[delay + i] = (out[delay + i] as number) + gain * (mid[i] as number);
  return out;
}

/** Automatic gain control: a slow level follower that brings everything towards a fixed loudness. */
function gainRiding(x: Float32Array): Float32Array {
  const out = new Float32Array(x.length);
  let level = 0.02;
  const target = 0.05;
  for (let i = 0; i < x.length; i++) {
    const v = Math.abs(x[i] as number);
    level += (v - level) * (v > level ? 0.002 : 0.0004);
    const gain = Math.min(20, target / Math.max(level, 1e-4));
    out[i] = (x[i] as number) * gain;
  }
  return out;
}

/** Noise suppression: a steady sound is learned as noise and pulled down over about two seconds. */
function suppressing(x: Float32Array): Float32Array {
  const out = new Float32Array(x.length);
  for (let i = 0; i < x.length; i++) {
    const t = i / FS;
    const inSteady = t > 0.5 && t < 4.5;
    const fadeDb = inSteady ? -9 * Math.min(1, (t - 0.5) / 2) : 0;
    out[i] = (x[i] as number) * Math.pow(10, fadeDb / 20);
  }
  return out;
}

function bandLimited(x: Float32Array): Float32Array {
  const filter = createCascade([...Array.from({ length: 6 }, () => lowpassSection(7000, FS))]);
  const out = new Float32Array(x.length);
  filter.process(x, out);
  return out;
}

describe("processing test", () => {
  it("is long enough to hold every part and stays inside full scale", () => {
    expect(test.durationSeconds).toBeGreaterThan(8);
    expect(test.signal.reduce((m, v) => Math.max(m, Math.abs(v)), 0)).toBeLessThan(0.5);
  });

  it("calls a clean phone clean, whatever the delay", () => {
    for (const delay of [0.05, 0.31, 0.9]) {
      const verdict = analyseProcessingTest(heard((x) => x, delay), test);
      expect(verdict.heard).toBe(true);
      expect(verdict.clean).toBe(true);
      expect(Math.abs(verdict.stepRangeDb - 12)).toBeLessThan(1);
      expect(Math.abs(verdict.steadyFadeDb)).toBeLessThan(1);
    }
  });

  it("notices gain riding by the squashed steps", () => {
    const verdict = analyseProcessingTest(heard(gainRiding), test);
    expect(verdict.gainRiding).toBe(true);
    expect(verdict.clean).toBe(false);
  });

  it("notices noise suppression by the fading steady tone", () => {
    const verdict = analyseProcessingTest(heard(suppressing), test);
    expect(verdict.noiseSuppression).toBe(true);
    expect(verdict.gainRiding).toBe(false);
  });

  it("notices a cut above 8 kHz", () => {
    const verdict = analyseProcessingTest(heard(bandLimited), test);
    expect(verdict.bandLimited).toBe(true);
    expect(verdict.gainRiding).toBe(false);
    expect(verdict.noiseSuppression).toBe(false);
  });

  it("calls a muffled mic covered, not band limited", () => {
    const muffled = (x: Float32Array): Float32Array => {
      const filter = createCascade(Array.from({ length: 2 }, () => lowpassSection(1500, FS)));
      const out = new Float32Array(x.length);
      filter.process(x, out);
      return out;
    };
    const verdict = analyseProcessingTest(heard(muffled), test);
    expect(verdict.covered).toBe(true);
    expect(verdict.bandLimited).toBe(false);
    expect(verdict.clean).toBe(false);
  });

  it("does not call a clean phone covered", () => {
    expect(analyseProcessingTest(heard(), test).covered).toBe(false);
  });

  it("says the phone did not hear itself when the recording is only room noise", () => {
    const rng = createRng(1);
    const silent = Float32Array.from({ length: 12 * FS }, () => 0.002 * gaussian(rng));
    const verdict = analyseProcessingTest(silent, test);
    expect(verdict.heard).toBe(false);
    expect(verdict.clean).toBe(false);
  });

  it("says nothing useful from a recording that stops early", () => {
    expect(analyseProcessingTest(new Float32Array(2 * FS), test).heard).toBe(false);
  });
});
