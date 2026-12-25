import { describe, expect, it } from "vitest";
import { LINE_FEATURES, createLineWatcher, scoreLine, type LineModel } from "./lines";

const SR = 48000;
const FFT = 8192;
const DT = 960 / SR;
const BINS = FFT / 2 + 1;
const BIN_HZ = SR / FFT;

/** Power spectra with a flat floor and one line at `bin` whose level follows `levelDb(t)` over the floor. */
function feed(levelDb: (t: number) => number, seconds: number, bin = 300, wobble = 0): { t: number; heightDb: number; slope3: number; flicker: number; frequency: number }[] {
  const watcher = createLineWatcher({ sampleRate: SR, fftSize: FFT, frameIntervalSeconds: DT });
  const out: { t: number; heightDb: number; slope3: number; flicker: number; frequency: number }[] = [];
  let seed = 7;
  const rand = (): number => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
  };
  for (let f = 0; f * DT < seconds; f++) {
    const t = f * DT;
    const power = new Float64Array(BINS);
    for (let k = 0; k < BINS; k++) power[k] = 1e-6 * (0.5 + rand());
    const swing = wobble > 0 ? 10 ** ((wobble * (rand() - 0.5)) / 10) : 1;
    power[bin] = 1e-6 * 10 ** (levelDb(t) / 10) * swing;
    const lines = watcher.update(power);
    for (const l of lines ?? []) {
      if (Math.abs(l.frequency - bin * BIN_HZ) < 2 * BIN_HZ) {
        out.push({ t, heightDb: l.features[0] as number, slope3: l.features[3] as number, flicker: l.features[8] as number, frequency: l.frequency });
      }
    }
  }
  return out;
}

describe("the line watcher", () => {
  it("describes every line with the same numbers, in order", () => {
    expect(LINE_FEATURES.length).toBe(28);
    const seen = feed(() => 15, 8);
    expect(seen.length).toBeGreaterThan(0);
  });

  it("says nothing until the spectrum has settled and the line has a second of history", () => {
    const seen = feed(() => 15, 8);
    expect(Math.min(...seen.map((s) => s.t))).toBeGreaterThanOrEqual(3);
  });

  it("measures a steady line's height and finds no climb", () => {
    const seen = feed(() => 15, 10);
    const last = seen[seen.length - 1];
    expect(last?.frequency).toBeCloseTo(300 * BIN_HZ, 6);
    expect(last?.heightDb).toBeGreaterThan(13);
    expect(last?.heightDb).toBeLessThan(17);
    expect(Math.abs(last?.slope3 ?? 99)).toBeLessThan(0.3);
  });

  it("measures a line climbing 2 dB a second", () => {
    const seen = feed((t) => 8 + 2 * t, 12);
    const last = seen[seen.length - 1];
    expect(last?.slope3).toBeGreaterThan(1.6);
    expect(last?.slope3).toBeLessThan(2.4);
  });

  it("reads a line that swings from frame to frame as flickering more than a steady one", () => {
    const steady = feed(() => 15, 10);
    const swinging = feed(() => 15, 10, 300, 12);
    expect(swinging[swinging.length - 1]?.flicker).toBeGreaterThan((steady[steady.length - 1]?.flicker ?? 1) * 3);
  });
});

describe("the line model", () => {
  it("scores with one hidden layer and a logistic output", () => {
    const n = LINE_FEATURES.length;
    const model: LineModel = {
      mean: new Array<number>(n).fill(0),
      scale: new Array<number>(n).fill(1),
      hidden: { weights: [Array.from({ length: n }, (_, i) => (i === 0 ? 1 : 0)), Array.from({ length: n }, (_, i) => (i === 0 ? -1 : 0))], bias: [0, 0] },
      out: { weights: [1, 1], bias: -2 },
      threshold: 0.5,
    };
    const x = new Float64Array(n);
    x[0] = 3;
    // relu(3) + relu(-3) - 2 = 1.
    expect(scoreLine(model, x)).toBeCloseTo(1 / (1 + Math.exp(-1)), 12);
    x[0] = -3;
    expect(scoreLine(model, x)).toBeCloseTo(1 / (1 + Math.exp(-1)), 12);
    x[0] = 0;
    expect(scoreLine(model, x)).toBeCloseTo(1 / (1 + Math.exp(2)), 12);
  });
});

describe("the line watcher's slow view", () => {
  it("sees a line creeping up half a dB a second over twenty seconds, which three seconds hide in the noise", () => {
    const watcher = createLineWatcher({ sampleRate: SR, fftSize: FFT, frameIntervalSeconds: DT });
    let last: Float64Array | null = null;
    for (let f = 0; f * DT < 26; f++) {
      const t = f * DT;
      const power = new Float64Array(BINS).fill(1e-6);
      power[300] = 1e-6 * 10 ** ((8 + 0.5 * t) / 10);
      for (const l of watcher.update(power) ?? []) if (Math.abs(l.frequency - 300 * BIN_HZ) < 2 * BIN_HZ) last = l.features;
    }
    const at = (name: (typeof LINE_FEATURES)[number]): number => last?.[LINE_FEATURES.indexOf(name)] as number;
    expect(at("slope20")).toBeGreaterThan(0.4);
    expect(at("slope20")).toBeLessThan(0.6);
    expect(at("rise20")).toBeGreaterThan(7);
    expect(at("presence10")).toBeGreaterThan(0.95);
  });
});

describe("the line watcher's hang after a phrase", () => {
  it("reads a line that keeps ringing after the music stops as hanging on", () => {
    const watcher = createLineWatcher({ sampleRate: SR, fftSize: FFT, frameIntervalSeconds: 0.1 });
    let last: Float64Array | null = null;
    for (let f = 0; f * 0.1 < 20; f++) {
      const t = f * 0.1;
      // Phrases of 1.5 s with 1 s gaps; in the gaps the spectrum falls 20 dB at once, the line only 4 dB a second.
      const phase = t % 2.5;
      const inGap = phase >= 1.5;
      const floor = inGap ? 1e-8 : 1e-6;
      const power = new Float64Array(BINS).fill(floor);
      power[300] = 1e-6 * 10 ** (12 / 10) * (inGap ? 10 ** ((-4 * (phase - 1.5)) / 10) : 1);
      for (const l of watcher.update(power) ?? []) if (Math.abs(l.frequency - 300 * BIN_HZ) < 2 * BIN_HZ) last = l.features;
    }
    const at = (name: (typeof LINE_FEATURES)[number]): number => last?.[LINE_FEATURES.indexOf(name)] as number;
    expect(at("hangCount")).toBeGreaterThan(2);
    expect(at("hangMedian")).toBeGreaterThan(10);
  });
});

describe("what tells a ring from a note", () => {
  const value = (hz: number, sway: number): { wander: number; off: number } => {
    const watcher = createLineWatcher({ sampleRate: SR, fftSize: FFT, frameIntervalSeconds: DT });
    let last: Float64Array | null = null;
    for (let f = 0; f * DT < 8; f++) {
      const power = new Float64Array(BINS).fill(1e-6);
      // A peak between bins, as a Hann-windowed sine leaves it, swaying like a vibrato.
      const at = (hz + sway * Math.sin(2 * Math.PI * 0.7 * f * DT)) / BIN_HZ;
      for (let k = Math.round(at) - 2; k <= Math.round(at) + 2; k++) power[k] = 1e-6 + 1e-4 * Math.exp(-((k - at) ** 2));
      for (const l of watcher.update(power) ?? []) if (Math.abs(l.frequency - hz) < 30) last = l.features;
    }
    const get = (name: (typeof LINE_FEATURES)[number]): number => last?.[LINE_FEATURES.indexOf(name)] as number;
    return { wander: get("wanderHz"), off: get("offNoteCents") };
  };

  it("reads a held pitch as still and a vibrato as wandering", () => {
    expect(value(1000, 0).wander).toBeLessThan(0.3);
    expect(value(1000, 8).wander).toBeGreaterThan(1.5);
  });

  it("reads how far a pitch sits from the nearest note", () => {
    expect(value(880, 0).off).toBeLessThan(5);
    expect(value(905, 0).off).toBeGreaterThan(40);
  });
});
