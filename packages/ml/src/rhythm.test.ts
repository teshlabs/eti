import { describe, expect, it } from "vitest";
import { testing } from "@eti/dsp";
import { createMelFrontend } from "./frontend";
import { createRhythmTracker, type RhythmFeatures } from "./rhythm";

const FS = 16000;

function analyse(signal: Float32Array): RhythmFeatures {
  const tracker = createRhythmTracker();
  createMelFrontend().push(signal, (f) => tracker.push(f));
  return tracker.features();
}

/** Short noise bursts, a drum-like strike, at a steady tempo over a quiet bed. */
function clicks(bpm: number, seconds: number, burstSeconds = 0.04): Float32Array {
  const out = new Float32Array(FS * seconds);
  const rng = testing.createRng(4);
  const period = Math.round((60 / bpm) * FS);
  for (let at = FS / 2; at < out.length; at += period) {
    for (let i = 0; i < burstSeconds * FS && at + i < out.length; i++) out[at + i] = 0.6 * testing.gaussian(rng) * Math.exp((-3 * i) / (burstSeconds * FS));
  }
  for (let i = 0; i < out.length; i++) out[i] = (out[i] as number) + 0.002 * testing.gaussian(rng);
  return out;
}

describe("rhythm features", () => {
  it.each([90, 120, 150])("finds the tempo of a %i BPM click track", (bpm) => {
    const f = analyse(clicks(bpm, 10));
    expect(f.tempoBpm).not.toBeNull();
    expect(Math.abs((f.tempoBpm as number) - bpm)).toBeLessThanOrEqual(4);
    expect(f.onsetsPerSecond).toBeGreaterThan((bpm / 60) * 0.8);
    expect(f.onsetsPerSecond).toBeLessThan((bpm / 60) * 1.25);
    expect(f.tempoStrength).toBeGreaterThan(0.3);
  });

  it("sees steady noise as having no pulse and almost no strikes", () => {
    const f = analyse(testing.pinkNoise({ sampleRate: FS, durationSeconds: 10, rms: 0.1 }));
    expect(f.tempoBpm).toBeNull();
    expect(f.onsetsPerSecond).toBeLessThan(0.8);
  });

  it("sees a held tone as sustained and not speech-like", () => {
    const f = analyse(testing.sine({ sampleRate: FS, durationSeconds: 6, frequency: 440, amplitude: 0.3 }));
    expect(f.variability).toBeLessThan(0.1);
    expect(f.onsetsPerSecond).toBeLessThan(0.5);
  });

  it("sees loudness wobbling at the rate of syllables as speech-like, and a slow swell as not", () => {
    const wobble = (hz: number): Float32Array => {
      const base = testing.pinkNoise({ sampleRate: FS, durationSeconds: 6, rms: 0.1 });
      return base.map((v, i) => v * (0.5 + 0.5 * Math.sin((2 * Math.PI * hz * i) / FS)));
    };
    expect(analyse(wobble(4.5)).speechModulation).toBeGreaterThan(0.5);
    expect(analyse(wobble(0.7)).speechModulation).toBeLessThan(0.25);
  });

  it("reports the low pitches' strikes apart from the rest", () => {
    // Low-pass the bursts so they sit under 500 Hz: a kick drum.
    const kick = clicks(120, 10);
    const filter = testing.sine; // keep the import used for symmetry with other tests
    void filter;
    const lowOnly = new Float32Array(kick.length);
    let state = 0;
    for (let i = 0; i < kick.length; i++) {
      state += 0.04 * ((kick[i] as number) - state);
      lowOnly[i] = state * 6;
    }
    const f = analyse(lowOnly);
    expect(f.lowOnsetsPerSecond).toBeGreaterThan(1.2);
  });

  it("reports the loudness in the energy figure", () => {
    const quiet = analyse(testing.pinkNoise({ sampleRate: FS, durationSeconds: 4, rms: 0.001 }));
    const loud = analyse(testing.pinkNoise({ sampleRate: FS, durationSeconds: 4, rms: 0.2 }));
    expect(loud.energy).toBeGreaterThan(quiet.energy + 3);
  });

  it("refuses a frame of the wrong size and can be reset", () => {
    const t = createRhythmTracker();
    expect(() => t.push(new Float32Array(10))).toThrow(RangeError);
    t.reset();
    expect(t.features().tempoBpm).toBeNull();
  });
});
