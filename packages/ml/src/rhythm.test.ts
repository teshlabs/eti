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
function clicks(
  bpm: number,
  seconds: number,
  burstSeconds = 0.04,
): Float32Array {
  const out = new Float32Array(FS * seconds);
  const rng = testing.createRng(4);
  const period = Math.round((60 / bpm) * FS);
  for (let at = FS / 2; at < out.length; at += period) {
    for (let i = 0; i < burstSeconds * FS && at + i < out.length; i++)
      out[at + i] =
        0.6 * testing.gaussian(rng) * Math.exp((-3 * i) / (burstSeconds * FS));
  }
  for (let i = 0; i < out.length; i++)
    out[i] = (out[i] as number) + 0.002 * testing.gaussian(rng);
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
    const f = analyse(
      testing.pinkNoise({ sampleRate: FS, durationSeconds: 10, rms: 0.1 }),
    );
    expect(f.tempoBpm).toBeNull();
    expect(f.onsetsPerSecond).toBeLessThan(0.8);
  });

  it("sees a held tone as sustained and not speech-like", () => {
    const f = analyse(
      testing.sine({
        sampleRate: FS,
        durationSeconds: 6,
        frequency: 440,
        amplitude: 0.3,
      }),
    );
    expect(f.variability).toBeLessThan(0.1);
    expect(f.onsetsPerSecond).toBeLessThan(0.5);
  });

  it("sees loudness wobbling at the rate of syllables as speech-like, and a slow swell as not", () => {
    const wobble = (hz: number): Float32Array => {
      const base = testing.pinkNoise({
        sampleRate: FS,
        durationSeconds: 6,
        rms: 0.1,
      });
      return base.map(
        (v, i) => v * (0.5 + 0.5 * Math.sin((2 * Math.PI * hz * i) / FS)),
      );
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

  it("counts bright strikes, a hi-hat, apart from low ones, and not a held chord", () => {
    // Eighth notes at 120 BPM: four bright ticks a second. A first difference makes them bright:
    // it keeps the top of the noise burst and loses the low end, as a hi-hat sounds.
    const ticks = clicks(240, 10, 0.02);
    const hat = new Float32Array(ticks.length);
    for (let i = 1; i < ticks.length; i++)
      hat[i] = 3 * ((ticks[i] as number) - (ticks[i - 1] as number));
    const f = analyse(hat);
    expect(f.highOnsetsPerSecond).toBeGreaterThan(4 * 0.75);
    expect(f.highOnsetsPerSecond).toBeLessThan(4 * 1.25);
    const pad = analyse(
      testing.sine({
        sampleRate: FS,
        durationSeconds: 10,
        frequency: 330,
        amplitude: 0.3,
      }),
    );
    expect(pad.highOnsetsPerSecond).toBeLessThan(0.3);
  });

  it("counts drum hits that rise across the range, and not a melody changing notes", () => {
    // Two hits a second, broadband, as a kick and snare sound through a phone.
    const drums = analyse(clicks(120, 10));
    expect(drums.percussiveOnsetsPerSecond).toBeGreaterThan(2 * 0.75);
    expect(drums.percussiveOnsetsPerSecond).toBeLessThan(2 * 1.25);
    // A sung line: four notes a second between 200 and 400 Hz, each faded in and out over 20 ms as a
    // voice glides, over a held chord. Notes change often in the low pitches, but nothing is struck.
    const melody = new Float32Array(FS * 10);
    const notes = [220, 247, 262, 294, 330, 294, 262, 247];
    const noteLength = FS / 4;
    const fade = Math.round(0.02 * FS);
    for (let i = 0; i < melody.length; i++) {
      const n = Math.floor(i / noteLength);
      const k = i - n * noteLength;
      const edge = Math.min(1, k / fade, (noteLength - k) / fade);
      const hz = notes[n % notes.length] as number;
      melody[i] =
        0.25 * edge * Math.sin((2 * Math.PI * hz * i) / FS) +
        0.1 * Math.sin((2 * Math.PI * 165 * i) / FS) +
        0.08 * Math.sin((2 * Math.PI * 196 * i) / FS);
    }
    expect(analyse(melody).percussiveOnsetsPerSecond).toBeLessThan(0.3);
  });

  it("reports the loudness in the energy figure", () => {
    const quiet = analyse(
      testing.pinkNoise({ sampleRate: FS, durationSeconds: 4, rms: 0.001 }),
    );
    const loud = analyse(
      testing.pinkNoise({ sampleRate: FS, durationSeconds: 4, rms: 0.2 }),
    );
    expect(loud.energy).toBeGreaterThan(quiet.energy + 3);
  });

  it("refuses a frame of the wrong size and can be reset", () => {
    const t = createRhythmTracker();
    expect(() => t.push(new Float32Array(10))).toThrow(RangeError);
    t.reset();
    expect(t.features().tempoBpm).toBeNull();
  });
});
