import { describe, expect, it } from "vitest";
import { createBandFilter, testing } from "@eti/dsp";
import { METRICS } from "@eti/knowledge";
import { createAnalysisPipeline, type AnalysisFrame } from "./pipeline";
import { createSituationBuilder } from "./situation";
import { createBalanceTracker, teachTemplates } from "./balance";

/**
 * How long each measured value takes to settle after the sound changes once. A fix is checked
 * against a reading taken after the change; if the meter has not caught up by then, the check
 * compares a half-moved number and says the wrong thing. So each metric's `integrationSeconds`
 * is not a guess: this harness feeds the real pipeline a synthetic signal that steps once,
 * finds when the value reaches 90 percent of its move and stays there (t90), and the stored
 * number must be within a second of it.
 */

const SR = 24000;
const BLOCK = SR / 10;
const { createRng, gaussian, pinkNoise, sine, feedbackTone } = testing;

/** Unit-RMS noise, band-limited when a band is given. */
function noise(seconds: number, seed: number, band?: [number, number]): Float32Array {
  if (!band) return pinkNoise({ sampleRate: SR, durationSeconds: seconds, rms: 1, seed });
  const rng = createRng(seed);
  const out = new Float32Array(Math.round(seconds * SR));
  for (let i = 0; i < out.length; i++) out[i] = gaussian(rng);
  createBandFilter(band[0], band[1], SR).process(out, out);
  let sum = 0;
  for (const v of out) sum += v * v;
  const norm = 1 / Math.sqrt(sum / out.length);
  for (let i = 0; i < out.length; i++) out[i] = (out[i] as number) * norm;
  return out;
}

/** Unit-RMS sum of steady sines at the given pitches: a band of sound with no random flutter, so a step in it is the only thing that moves. */
function tones(seconds: number, freqs: number[]): Float32Array {
  const out = new Float32Array(Math.round(seconds * SR));
  freqs.forEach((f, k) => {
    for (let i = 0; i < out.length; i++) out[i] = (out[i] as number) + Math.sin((2 * Math.PI * f * i) / SR + k * 1.3);
  });
  // Each sine has power one half, so the sum of n has power n over two.
  const norm = Math.sqrt(2 / freqs.length);
  for (let i = 0; i < out.length; i++) out[i] = (out[i] as number) * norm;
  return out;
}

/** The pitches of the third-octave bands inside a range. */
const thirdOctaves = (lo: number, hi: number): number[] => Array.from({ length: 25 }, (_, i) => 50 * Math.pow(2, i / 3)).filter((c) => c >= lo && c < hi);

interface Part {
  src: Float32Array;
  /** Level of this part in dBFS (RMS) at time t. */
  db: (t: number) => number;
}

function mix(seconds: number, parts: Part[]): Float32Array {
  const out = new Float32Array(Math.round(seconds * SR));
  for (const p of parts) {
    for (let i = 0; i < out.length; i++) {
      out[i] = (out[i] as number) + (p.src[i] as number) * Math.pow(10, p.db(i / SR) / 20);
    }
  }
  return out;
}

interface Run {
  times: number[];
  frames: AnalysisFrame[];
}

function run(signal: Float32Array): Run {
  const pipe = createAnalysisPipeline({ sampleRate: SR });
  const times: number[] = [];
  const frames: AnalysisFrame[] = [];
  for (let at = 0; at + BLOCK <= signal.length; at += BLOCK) {
    pipe.push(signal.subarray(at, at + BLOCK));
    const f = pipe.frame();
    times.push(f.timeSeconds);
    frames.push(f);
  }
  return { times, frames };
}

/** Seconds after the step until the series is within 10 percent of its move for good. */
function t90(times: number[], values: Array<number | null>, stepAt: number): number {
  const inRange = (from: number, to: number): number[] => values.filter((v, i): v is number => v !== null && (times[i] as number) >= from && (times[i] as number) < to);
  const mean = (xs: number[]): number => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
  const before = mean(inRange(stepAt - 5, stepAt));
  const end = times[times.length - 1] as number;
  const after = mean(inRange(end - 5, end + 1));
  const move = Math.abs(after - before);
  if (!(move >= 0.5)) throw new Error(`the signal did not move the value (before ${before}, after ${after})`);
  // Ten percent of the move, but never under the flutter a noisy band shows on its own, or a steady value would never count as settled.
  const tolerance = Math.max(0.1 * move, FLUTTER_DB);
  let last = stepAt;
  for (let i = 0; i < times.length; i++) {
    const v = values[i];
    if ((times[i] as number) < stepAt || v === null || v === undefined) continue;
    if (Math.abs(v - after) > tolerance) last = times[i] as number;
  }
  return Math.max(0, last - stepAt);
}

function situationSeries(r: Run, pick: (m: Readonly<Record<string, number | null | undefined>>) => number | null): Array<number | null> {
  const b = createSituationBuilder();
  return r.frames.map((frame) =>
    pick(b.update({ frame, moment: "worship", instruments: null, speechModulation: null, offsetDb: 100, doseFraction: 0, room: null, mixerKind: "digital", gearGeq: true, programPresent: true }).metrics),
  );
}

/** Step sizes. The tone zones use a bigger step so the move stands well above the flutter of a noise-fed band. */
const STEP = 4;
const ZONE_STEP = 12;
const FLUTTER_DB = 1;
const DROP = (stepAt: number, base: number, by = STEP) => (t: number) => (t < stepAt ? base : base - by);

/** Pink bed with one band of noise on top that drops 4 dB. */
function zoneSignal(seconds: number, stepAt: number, band: [number, number], seed: number): Float32Array {
  return mix(seconds, [
    { src: noise(seconds, seed), db: () => -52 },
    { src: tones(seconds, thirdOctaves(band[0], band[1])), db: DROP(stepAt, -26, ZONE_STEP) },
  ]);
}

function swingSignal(seconds: number, stepAt: number): Float32Array {
  // Speech-like level: loud and quiet halves of 2 s. Before the step the swing is 12 dB, after it 2 dB.
  return mix(seconds, [
    {
      src: noise(seconds, 11),
      db: (t) => -30 + (Math.floor(t / 2) % 2 === 0 ? 1 : -1) * (t < stepAt ? 6 : 1),
    },
  ]);
}

function peakSignal(seconds: number, stepAt: number): Float32Array {
  // A loud second every 5 s before the step, none after.
  return mix(seconds, [{ src: noise(seconds, 12), db: (t) => -34 + (t < stepAt && t % 5 < 1 ? 12 : 0) }]);
}

function sibilanceSignal(seconds: number, stepAt: number): Float32Array {
  // Held, not gated: a gated burst ripples at the burst rate, and the meter's own half second of smoothing is what is being timed here.
  const bursts = tones(seconds, [5500, 6500, 7500, 8500]);
  return mix(seconds, [
    { src: tones(seconds, [180, 300, 500, 900, 1500, 2400]), db: () => -30 },
    { src: bursts, db: (t) => (t < stepAt ? -22 : -30) },
  ]);
}

/** A kick every half second over a steady 45 Hz bass. With `stopAt`, the kicks stop there. */
function kickSignal(seconds: number, stepAt: number, stopAt: number | null): Float32Array {
  const out = sine({ sampleRate: SR, durationSeconds: seconds, frequency: 45, amplitude: Math.pow(10, -42 / 20) });
  for (let hit = 0.5; hit < seconds - 0.5; hit += 0.5) {
    if (stopAt !== null && hit >= stopAt) break;
    const gain = stopAt !== null || hit < stepAt ? 0.35 : 0.35 * Math.pow(10, -STEP / 20);
    const start = Math.round(hit * SR);
    for (let k = 0; k < 0.4 * SR; k++) out[start + k] = (out[start + k] as number) + gain * Math.exp(-k / (0.06 * SR)) * Math.sin((2 * Math.PI * 55 * k) / SR);
  }
  return out;
}

const ZONES: Array<[string, [number, number]]> = [
  ["boom", [50, 160]],
  ["warmth", [160, 400]],
  ["body", [400, 1000]],
  ["clarity", [1000, 5000]],
  ["air", [5000, 10000]],
];

type Measured = Record<string, number>;

function measureAll(): Measured {
  const out: Measured = {};
  const set = (keys: string[], v: number): void => {
    for (const k of keys) out[k] = v;
  };

  {
    const r = run(mix(40, [{ src: noise(40, 1), db: DROP(20, -30) }]));
    set(["level.dbfs", "level.spl_a", "level.over_moment_db", "level.under_moment_db"], t90(r.times, situationSeries(r, (m) => m["level.dbfs"] ?? null), 20));
  }
  // Zones are read against the body zone, so a drop in the body zone shows up in the other zones (the boom zone is the one timed), while its own number barely moves.
  for (const [name, band] of ZONES) {
    const r = run(zoneSignal(40, 20, band, 20 + name.length));
    let v: number;
    try {
      v = t90(r.times, situationSeries(r, (m) => m[`zone.${name === "body" ? "boom" : name}.dev_db`] ?? null), 20);
    } catch (e) {
      throw new Error(`zone ${name}: ${(e as Error).message}`, { cause: e });
    }
    set([`zone.${name}.dev_db`], v);
    if (name === "clarity") set(["speech.clarity_gap_db"], v);
    if (name === "body") set(["band.vocal_cover_db"], v);
    if (name === "air") set(["noise.hiss_db"], v);
  }
  {
    // A tone, not a band of noise: noise leaks into the bands either side of the honk, and the value is the honk against them.
    const honk = sine({ sampleRate: SR, durationSeconds: 40, frequency: 1050, amplitude: 1 });
    const r = run(mix(40, [{ src: noise(40, 31), db: () => -42 }, { src: honk, db: DROP(20, -26) }]));
    set(["tone.nasal_db"], t90(r.times, situationSeries(r, (m) => m["tone.nasal_db"] ?? null), 20));
  }
  {
    const hum = sine({ sampleRate: SR, durationSeconds: 40, frequency: 50, amplitude: 1 });
    const r = run(mix(40, [{ src: noise(40, 32), db: () => -52 }, { src: hum, db: (t) => (t < 20 ? -26 : -50) }]));
    set(["noise.hum_db"], t90(r.times, situationSeries(r, (m) => m["noise.hum_db"] ?? null), 20));
  }
  {
    const r = run(swingSignal(75, 40));
    set(["level.swing_db"], t90(r.times, situationSeries(r, (m) => m["level.swing_db"] ?? null), 40));
    const p = run(peakSignal(75, 40));
    set(["level.peak_jump_db"], t90(p.times, situationSeries(p, (m) => m["level.peak_jump_db"] ?? null), 40));
  }
  {
    const r = run(sibilanceSignal(40, 20));
    set(["sibilance.ratio_db"], t90(r.times, situationSeries(r, (m) => m["sibilance.ratio_db"] ?? null), 20));
  }
  {
    const r = run(kickSignal(40, 20, null));
    set(["lowend.kick_punch_db"], t90(r.times, situationSeries(r, (m) => m["lowend.kick_punch_db"] ?? null), 20));
    set(["lowend.sustained_over_punch_db"], t90(r.times, situationSeries(r, (m) => m["lowend.sustained_over_punch_db"] ?? null), 20));
  }
  {
    const r = run(kickSignal(85, 0, 40));
    set(["lowend.kick_count", "lowend.thump_count"], t90(r.times, situationSeries(r, (m) => m["lowend.kick_count"] ?? null), 40));
  }
  {
    const tone = feedbackTone({ sampleRate: SR, durationSeconds: 40, frequency: 1000, startAmplitude: 0.01, growthDbPerSecond: 30, ceilingAmplitude: 0.2 });
    const r = run(mix(40, [{ src: noise(40, 41), db: () => -40 }, { src: tone, db: (t) => (t < 20 ? 0 : -120) }]));
    // The tail is read off the same detector status, so it settles with the risk.
    set(["feedback.risk", "feedback.tail_s"], t90(r.times, situationSeries(r, (m) => m["feedback.risk"] ?? null), 20));
  }
  {
    // Balance: voice-like and keys-like noise, taught alone, then mixed with the keys dropping 4 dB.
    const taughtFrames = (band: [number, number] | null, seed: number): number[][] => {
      const r = run(band ? mix(20, [{ src: noise(20, seed, band), db: () => -30 }]) : mix(20, [{ src: noise(20, seed), db: () => -60 }]));
      return r.frames.slice(40).map((f) => f.bands.levelsDb);
    };
    const taught = teachTemplates(
      taughtFrames(null, 50),
      [
        { group: "main-voice", frames: taughtFrames([200, 3000], 51) },
        { group: "keys", frames: taughtFrames([60, 800], 52) },
      ],
      0,
    );
    const r = run(
      mix(45, [
        { src: noise(45, 53, [200, 3000]), db: () => -30 },
        { src: noise(45, 54, [60, 800]), db: DROP(25, -30) },
        { src: noise(45, 55), db: () => -60 },
      ]),
    );
    const tracker = createBalanceTracker(taught);
    const values = r.frames.map((f) => tracker.update(f.timeSeconds, f.bands.levelsDb, "worship", null)?.relativeDb["keys"] ?? null);
    // The relative level is measured, not the off-range value: the range only clips it, so it can settle sooner but never later.
    const v = t90(r.times, values, 25);
    set(["balance.dominance_db"], v);
    for (const g of ["backing", "choir", "keys", "organ", "kit", "bass", "guitar", "violin", "horns", "perc", "talking"]) set([`balance.${g}_off_db`], v);
  }
  {
    // The singer against the band comes from the level reader, which reads the last ten seconds of sound every two
    // seconds (apps/web whole-ear-worker). What is timed here is that clip and its cadence, not the network: the
    // reading is the gap the whole clip carries, the singer dropping 12 dB under a steady band at the step.
    const r = run(mix(45, [{ src: noise(45, 61), db: () => -40 }]));
    const voiceDb = (t: number): number => (t < 20 ? -2 : -14);
    const b = createSituationBuilder();
    let reading: { gapDb: number; buriedBelowDb: number; timeSeconds: number } | null = null;
    const values = r.frames.map((frame) => {
      const t = frame.timeSeconds;
      if (t >= 10 && Math.abs(t / 2 - Math.round(t / 2)) < 1e-6) {
        let power = 0;
        for (let k = 0; k < 100; k++) power += Math.pow(10, voiceDb(t - 10 + (k + 0.5) / 10) / 10) / 100;
        reading = { gapDb: 10 * Math.log10(power), buriedBelowDb: -13.5, timeSeconds: t };
      }
      const m = b.update({ frame, moment: "worship", instruments: [{ id: "voices", score: 0.9, present: true }], speechModulation: null, offsetDb: 100, doseFraction: 0, room: null, mixerKind: "digital", gearGeq: true, programPresent: true, voiceLevel: reading }).metrics;
      return m["band.voice_buried_db"] ?? null;
    });
    // The other calls from the same reader arrive on the same clip and cadence.
    set(["band.voice_buried_db", "band.part_over_db", "tone.part_warmth", "tone.part_body", "tone.part_clarity"], t90(r.times, values, 20));
  }
  return out;
}

let measured: Measured | null = null;
const getMeasured = (): Measured => (measured ??= measureAll());

describe("how long each measured value takes to settle", () => {
  it("stores integrationSeconds within a second of the measured step response, and null where nothing can drive it", { timeout: 300000 }, () => {
    const m = getMeasured();
    for (const [id, info] of Object.entries(METRICS)) {
      if (info.integrationSeconds === null) {
        expect(m[id], `${id} is stored as not driveable but the harness measured it`).toBeUndefined();
        continue;
      }
      const got = m[id];
      expect(got, `${id} has no step scenario in the harness`).toBeDefined();
      expect(Math.abs(info.integrationSeconds - Math.max(1, Math.ceil(got as number))), `${id}: stored ${info.integrationSeconds}, measured ${got}`).toBeLessThanOrEqual(1);
    }
  });

  it("the twenty-second windows settle slower than the one-second meters", { timeout: 300000 }, () => {
    const m = getMeasured();
    expect(m["level.dbfs"] as number).toBeLessThan(m["level.swing_db"] as number);
    expect(m["level.swing_db"] as number).toBeGreaterThan(10);
  });
});
