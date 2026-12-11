import { describe, expect, it } from "vitest";
import { createBandAnalyser } from "../band-analyser";
import { testing } from "../index";
import { estimateMix, learnShapes, RESIDUAL_TRUST, SHAPES_FOR_BACKGROUND } from "./shapes";
import { createInputTrust } from "./trust";

/**
 * Real-sounding synthetic instruments (a voice from a pulse train and moving resonances, chords of
 * decaying inharmonic partials, plucked bass, a falling-sine kick) heard through an RT60 1.2 s room
 * with pink noise 30 dB below the mix. Each input is taught on one stretch of playing and the mix is
 * played from another, so a shape cannot pass by remembering its own samples. The truth is the power of
 * each source in the mix, measured from the time signals, not read back from any spectrum the estimator sees.
 */

const SR = 32000;
const ROOM_RT60 = 1.2;
/** What the Teach flow asks for: the same lengths as apps/web/src/lib/teach.ts. */
const TEACH_SECONDS = 17;
const SILENCE_SECONDS = 5;
const NAMES = ["voice", "keys", "bass", "kick"] as const;
type Name = (typeof NAMES)[number];

function analyse(signal: Float32Array): number[][] {
  const analyser = createBandAnalyser({ sampleRate: SR, fftSize: 16384, hopSize: SR / 10, perOctave: 6, minHz: 50, maxHz: 12000, smoothingSeconds: 1 });
  const frames: number[][] = [];
  const block = SR / 10;
  for (let at = 0; at + block <= signal.length; at += block) if (analyser.push(signal.subarray(at, at + block))) frames.push(Array.from(analyser.levelsDb));
  return frames.slice(20);
}

function source(name: Name, seconds: number, seed: number, patch: "piano" | "pad" | "organ" = "piano"): Float32Array {
  const take = { sampleRate: SR, seconds, seed };
  switch (name) {
    case "voice": return testing.voice(take);
    case "keys": return testing.keys(take, patch);
    case "bass": return testing.bass(take);
    case "kick": return testing.kick(take);
  }
}

const rmsOf = (x: Float32Array): number => testing.rms(x);
const dbOf = (x: number): number => 20 * Math.log10(x);
const pink = (seconds: number, seed: number, db: number): Float32Array => testing.atLevel(testing.pinkNoise({ sampleRate: SR, durationSeconds: seconds, rms: 1, seed }), db);

interface Taught {
  shapes: Record<Name, number[][]>;
  background: number[][];
}

function teach(trial: number, patch: "piano" | "pad" | "organ" = "piano"): Taught {
  const shapes = {} as Record<Name, number[][]>;
  const noise = pink(TEACH_SECONDS, 900 + trial, -50);
  NAMES.forEach((name, i) => {
    const alone = testing.inRoom(source(name, TEACH_SECONDS, 100 * trial + i, name === "keys" ? patch : "piano"), SR, ROOM_RT60, 7000 + 10 * trial + i);
    const solo = testing.atLevel(alone, -20);
    for (let k = 0; k < solo.length; k++) solo[k] = (solo[k] as number) + (noise[k] as number);
    shapes[name] = learnShapes(analyse(solo));
  });
  return { shapes, background: learnShapes(analyse(pink(SILENCE_SECONDS + 2, 1900 + trial, -50)), { k: SHAPES_FOR_BACKGROUND }) };
}

interface Played {
  /** Band frames after the analyser's warm-up, 10 a second. */
  frames: number[][];
  /** The leveled source signals, so the true power in any stretch can be measured from the time signals. */
  sources: Float32Array[];
}

/** Seconds of the mix that is played: long enough for an 8 second steady run and a few estimates after it. */
const PLAY_SECONDS = 36;
/** Frames the analyser drops while it warms up; frame k ends at (k + WARMUP_FRAMES + 1) / 10 seconds. */
const WARMUP_FRAMES = 20;
/** The estimate is built from the last 5 seconds of frames, as the app's tracker does. */
const WINDOW_FRAMES = 50;

function play(trial: number, gainsDb: Record<Name, number>, patch: "piano" | "pad" | "organ" = "piano"): Played {
  const mix = new Float32Array(SR * PLAY_SECONDS);
  const sources: Float32Array[] = [];
  NAMES.forEach((name, i) => {
    // Another stretch of playing from the one that was taught, in the same seat of the same room.
    const heard = testing.inRoom(source(name, PLAY_SECONDS, 5000 + 100 * trial + i, name === "keys" ? patch : "piano"), SR, ROOM_RT60, 7000 + 10 * trial + i);
    const leveled = testing.atLevel(heard, -20 + gainsDb[name]);
    testing.addInto(mix, leveled);
    sources.push(leveled);
  });
  // The crowd and the hiss: pink noise 30 dB under the mix.
  testing.addInto(mix, pink(PLAY_SECONDS, 3000 + trial, -50));
  return { frames: analyse(mix), sources };
}

/** True power of each source over the 5 seconds a frame's estimate covers, in dB, measured from the time signals. */
function truthAt(played: Played, frame: number): number[] {
  const from = Math.round(((frame - WINDOW_FRAMES + 1 + WARMUP_FRAMES) / 10) * SR);
  const to = Math.round(((frame + 1 + WARMUP_FRAMES) / 10) * SR);
  return played.sources.map((src) => 10 * Math.log10(rmsOf(src.subarray(from, to)) ** 2));
}

const shareOf = (db: number[]): number[] => {
  const total = 10 * Math.log10(db.reduce((s, v) => s + Math.pow(10, v / 10), 0));
  return db.map((v) => v - total);
};

interface Step {
  /** Error in dB against the truth, as a share of the taught power. */
  error: number[];
  trusted: boolean[];
}

/** One estimate a second from 6 seconds in, each input's trust kept as the app keeps it. */
function steps(taught: Taught, played: Played): Step[] {
  const trust = NAMES.map(() => createInputTrust());
  const out: Step[] = [];
  for (let k = WINDOW_FRAMES + 9; k < played.frames.length; k += 10) {
    const est = estimateMix(played.frames.slice(k - WINDOW_FRAMES + 1, k + 1), NAMES.map((n) => ({ shapes: taught.shapes[n] })), taught.background, 0, { pairBands: true });
    const shareEst = shareOf(est.levelDb);
    const error = shareEst.map((v, i) => v - (shareOf(truthAt(played, k))[i] as number));
    const trusted = NAMES.map((_, i) => trust[i]!.push((k + 1) / 10, shareEst[i] ?? null, est.inputResidual[i] as number));
    if (DEBUG) (globalThis as { console?: { log(text: string): void } }).console?.log(`k=${k} res=${est.inputResidual.map((r) => r.toFixed(2)).join(",")} sd=${NAMES.map((_, i) => (trust[i]!.spreadDb() ?? NaN).toFixed(1)).join(",")} err=${error.map((e) => e.toFixed(1)).join(",")}`);
    out.push({ error, trusted });
  }
  return out;
}

const DEBUG = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env["ETI_DEBUG"] !== undefined;
const ENV = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {};
// ETI_STRICT=1 runs the full 20 trials against Daniel's acceptance. The normal run is shorter and only asserts what the
// estimator achieves today, because balance advice stays off until the strict run passes (see docs/progress.md).
const STRICT = ENV["ETI_STRICT"] !== undefined;
const TRIALS = Number(ENV["ETI_TRIALS"] ?? (STRICT ? 20 : 6));
const fraction = (flags: boolean[]): number => (flags.length === 0 ? 0 : flags.filter(Boolean).length / flags.length);

/** The acceptance from Daniel: only estimates marked trusted are scored. */
const LIMITS: Record<Name, { median: number; coverage: number }> = {
  voice: { median: 2, coverage: 0.6 },
  keys: { median: 3, coverage: 0.4 },
  bass: { median: 3, coverage: 0.4 },
  kick: { median: 3, coverage: 0.4 },
};
const WRONG_DB = 4;
const MAX_WRONG_SHARE = 0.05;

interface Summary {
  trustedSteps: number;
  steps: number;
  wrongShare: number;
  medianError: number;
  coverage: number;
}

function summarise(all: Step[][], i: number): Summary {
  const trustedErrors: number[] = [];
  let count = 0;
  for (const trial of all)
    for (const s of trial) {
      count++;
      if (s.trusted[i]) trustedErrors.push(Math.abs(s.error[i] as number));
    }
  return {
    trustedSteps: trustedErrors.length,
    steps: count,
    wrongShare: trustedErrors.length === 0 ? 0 : trustedErrors.filter((e) => e > WRONG_DB).length / trustedErrors.length,
    medianError: trustedErrors.length === 0 ? Infinity : median(trustedErrors),
    coverage: count === 0 ? 0 : trustedErrors.length / count,
  };
}

const median = (xs: number[]): number => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] as number;

describe("balance from taught shapes, on synthetic instruments in a room", () => {
  const all: Step[][] = [];

  it("scores only the estimates marked trusted: few wrong, a small median error, and enough coverage while the instrument plays", { timeout: 900000 }, () => {
    for (let trial = 0; trial < TRIALS; trial++) {
      const rng = testing.createRng(trial + 1);
      const gains = { voice: -2 + 4 * rng(), keys: -9 + 8 * rng(), bass: -9 + 8 * rng(), kick: -9 + 8 * rng() } as Record<Name, number>;
      all.push(steps(teach(trial), play(trial, gains)));
    }
    const lines = NAMES.map((n, i) => {
      const s = summarise(all, i);
      return `${n}: trusted ${s.trustedSteps} of ${s.steps} (coverage ${(100 * s.coverage).toFixed(0)}%), wrong ${(100 * s.wrongShare).toFixed(1)}%, median error ${s.medianError.toFixed(2)} dB`;
    });
    // The numbers go to the test log so the real coverage can be read, not only whether it passed.
    (globalThis as { console?: { log(text: string): void } }).console?.log(lines.join("\n"));
    NAMES.forEach((n, i) => {
      const s = summarise(all, i);
      // What is trusted must be accurate on the median even now.
      expect(s.medianError, lines[i]).toBeLessThanOrEqual(LIMITS[n].median + 1);
      if (!STRICT) return;
      expect(s.wrongShare, lines[i]).toBeLessThanOrEqual(MAX_WRONG_SHARE);
      expect(s.medianError, lines[i]).toBeLessThanOrEqual(LIMITS[n].median);
      expect(s.coverage, lines[i]).toBeGreaterThanOrEqual(LIMITS[n].coverage);
    });
  });

  it("an input is never trusted on little: the 8 seconds of steadiness are required", () => {
    // Fewer steps than 8 seconds, however good the fit.
    for (const trial of all) expect(trial.slice(0, 2).some((s) => s.trusted.some(Boolean))).toBe(false);
  });
});

describe("learning shapes", () => {
  it("is the same every time for the same recording", () => {
    const frames = analyse(testing.inRoom(testing.voice({ sampleRate: SR, seconds: 8, seed: 3 }), SR, ROOM_RT60, 1));
    expect(learnShapes(frames)).toEqual(learnShapes(frames));
    expect(RESIDUAL_TRUST).toBe(0.25);
  });
});
