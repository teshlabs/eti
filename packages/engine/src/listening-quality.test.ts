import { describe, expect, it } from "vitest";
import { testing } from "@eti/dsp";
import { createAnalysisPipeline } from "./pipeline";
import { createListeningQualityMeter, type ListeningQuality } from "./listening-quality";

const SR = 48000;
const { pinkNoise, createRng, gaussian } = testing;

/**
 * Music-like sound: pink noise whose loudness swings like a song (bars of loud and soft, beats), so the
 * loud and quiet tenths of the levels are apart as in real music. Optionally under a steady noise.
 */
function song(seconds: number, opts: { rms?: number; noiseDb?: number; lowpassHz?: number } = {}): Float32Array {
  const rng = createRng(11);
  const x = pinkNoise({ sampleRate: SR, durationSeconds: seconds, rms: 1, seed: 3 });
  const rms = opts.rms ?? 0.1;
  for (let i = 0; i < x.length; i++) {
    const t = i / SR;
    // Beats four times a second and phrases every 4 s: about 20 dB between the loud and quiet tenths.
    const beat = Math.exp(-((t * 4) % 1) * 6);
    const phrase = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin((2 * Math.PI * t) / 4));
    x[i] = (x[i] as number) * rms * (0.15 + beat) * phrase;
  }
  if (opts.lowpassHz) {
    // A hand over the mic: a steep low-pass, two one-pole stages.
    const a = Math.exp((-2 * Math.PI * opts.lowpassHz) / SR);
    for (let pass = 0; pass < 4; pass++) {
      let y = 0;
      for (let i = 0; i < x.length; i++) {
        y = (1 - a) * (x[i] as number) + a * y;
        x[i] = y;
      }
    }
  }
  if (opts.noiseDb !== undefined) {
    // A fan: steady broadband noise at noiseDb relative to the song's RMS.
    let s = 0;
    for (let i = 0; i < x.length; i++) s += (x[i] as number) ** 2;
    const level = Math.sqrt(s / x.length) * 10 ** (opts.noiseDb / 20);
    for (let i = 0; i < x.length; i++) x[i] = (x[i] as number) + level * gaussian(rng);
  }
  return x;
}

const rmsOf = (x: Float32Array): number => Math.sqrt(x.reduce((s, v) => s + v * v, 0) / x.length);

/** A room with nothing playing: steady noise at an RMS. */
const room = (seconds: number, rms: number): Float32Array => pinkNoise({ sampleRate: SR, durationSeconds: seconds, rms, seed: 9 });

/** The quality after the whole signal, frame by frame through the real pipeline, as the app reads it. */
function judge(signal: Float32Array, extra: { motion?: number; processingOn?: boolean } = {}, roomBefore?: Float32Array): ListeningQuality {
  const pipeline = createAnalysisPipeline({ sampleRate: SR });
  const meter = createListeningQualityMeter();
  // The room heard before the song, as on a Sunday: its quiet floor is what the song is judged against.
  if (roomBefore) signal = Float32Array.from([...roomBefore, ...signal]);
  let q: ListeningQuality = { score: 1, reasons: [] };
  const block = SR / 10;
  for (let i = 0; i + block <= signal.length; i += block) {
    pipeline.push(signal.subarray(i, i + block));
    q = meter.update({ frame: pipeline.frame(), programPresent: !roomBefore || i >= roomBefore.length, ...extra });
  }
  return q;
}

const ids = (q: ListeningQuality): string[] => q.reasons.map((r) => r.id);

describe("listening quality, from what the phone hears", { timeout: 15_000 }, () => {
  it("reads full marks for music clearly over a quiet room", () => {
    const q = judge(song(25), {}, room(15, 0.001));
    expect(q.score).toBeGreaterThan(0.97);
    expect(q.reasons).toEqual([]);
  });

  it("takes some off for a fan close under the music, and says so", () => {
    // A fan near the phone: it is there between songs too, so the room's floor is the fan.
    const q = judge(song(25, { noiseDb: -12 }), {}, room(15, rmsOf(song(25)) * 10 ** (-12 / 20)));
    expect(ids(q)).toContain("noise-near");
    expect(q.score).toBeLessThan(0.9);
    expect(q.score).toBeGreaterThan(0.6);
  });

  it("takes more off the closer the noise is to the music", () => {
    const level = rmsOf(song(25));
    const far = judge(song(25, { noiseDb: -16 }), {}, room(15, level * 10 ** (-16 / 20))).score;
    const near = judge(song(25, { noiseDb: -6 }), {}, room(15, level * 10 ** (-6 / 20))).score;
    expect(near, `near ${near} far ${far}`).toBeLessThan(far);
  }, 30_000);

  it("calls a covered microphone muffled", () => {
    const q = judge(song(25, { lowpassHz: 400 }));
    expect(ids(q)[0]).toBe("muffled");
    expect(q.score).toBeLessThan(0.75);
  });

  it("does not call a dull but open mix muffled", () => {
    // A warm mix: the top 12 dB down, which is a choice of sound, not a blocked mic.
    expect(ids(judge(song(25, { lowpassHz: 3000 })))).not.toContain("muffled");
  });

  it("takes a little off for light peaks on the ceiling and a lot for overload", () => {
    const light = song(25, { rms: 0.1 });
    for (let at = SR; at < light.length; at += SR / 2) for (let i = 0; i < 0.003 * SR; i++) light[at + i] = 1;
    const ql = judge(light);
    expect(ids(ql), JSON.stringify(ql)).toContain("peaks");
    expect(ql.score, JSON.stringify(ql)).toBeGreaterThan(0.85);
    const loud = song(25, { rms: 3 }).map((v) => Math.max(-1, Math.min(1, v)));
    const qo = judge(loud);
    expect(ids(qo)[0]).toBe("overload");
    expect(qo.score).toBeLessThan(0.5);
  });

  it("takes some off when the phone is moving, and for the phone's own processing", () => {
    const q = judge(song(25), { motion: 2, processingOn: true });
    expect(ids(q)).toEqual(expect.arrayContaining(["moving", "processing"]));
    expect(q.score).toBeLessThan(0.7);
  });

  it("follows a change over seconds, not from one odd moment", () => {
    const pipeline = createAnalysisPipeline({ sampleRate: SR });
    const meter = createListeningQualityMeter();
    const x = song(25);
    let q: ListeningQuality = { score: 1, reasons: [] };
    for (let i = 0; i + SR / 10 <= x.length; i += SR / 10) {
      pipeline.push(x.subarray(i, i + SR / 10));
      // One tenth of a second of the phone being knocked, at 20 s.
      q = meter.update({ frame: pipeline.frame(), programPresent: true, motion: Math.abs(i / SR - 20) < 0.05 ? 3 : 0 });
      if (i / SR > 20 && i / SR < 20.2) expect(q.score).toBeGreaterThan(0.9);
    }
    expect(q.score).toBeGreaterThan(0.97);
  });
});
