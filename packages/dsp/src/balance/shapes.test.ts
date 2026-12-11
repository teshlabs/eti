import { describe, expect, it } from "vitest";
import { createBandAnalyser } from "../band-analyser";
import { testing } from "../index";
import { estimateMix, learnShapes, RESIDUAL_TRUST, SHAPES_FOR_BACKGROUND } from "./shapes";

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
  frames: number[][];
  truthDb: number[];
}

function play(trial: number, gainsDb: Record<Name, number>, patch: "piano" | "pad" | "organ" = "piano"): Played {
  const seconds = 14;
  const mix = new Float32Array(SR * seconds);
  const power: number[] = [];
  NAMES.forEach((name, i) => {
    // Another stretch of playing from the one that was taught, in the same seat of the same room.
    const heard = testing.inRoom(source(name, seconds, 5000 + 100 * trial + i, name === "keys" ? patch : "piano"), SR, ROOM_RT60, 7000 + 10 * trial + i);
    const leveled = testing.atLevel(heard, -20 + gainsDb[name]);
    testing.addInto(mix, leveled);
    power.push(rmsOf(leveled) ** 2);
  });
  // The crowd and the hiss: pink noise 30 dB under the mix.
  testing.addInto(mix, pink(seconds, 3000 + trial, -50));
  return { frames: analyse(mix).slice(-50), truthDb: power.map((p) => 10 * Math.log10(p)) };
}

function errors(taught: Taught, played: Played): number[] {
  const est = estimateMix(played.frames, NAMES.map((n) => ({ shapes: taught.shapes[n] })), taught.background, 0);
  // Share of the taught power, in dB, so the voice is judged too and not only the others against it.
  const norm = (db: number[]): number[] => {
    const total = 10 * Math.log10(db.reduce((s, v) => s + Math.pow(10, v / 10), 0));
    return db.map((v) => v - total);
  };
  const a = norm(est.levelDb);
  const b = norm(played.truthDb);
  return a.map((v, i) => v - (b[i] as number));
}

const median = (xs: number[]): number => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] as number;
const p90 = (xs: number[]): number => [...xs].sort((a, b) => a - b)[Math.floor(xs.length * 0.9)] as number;

describe("balance from taught shapes, on synthetic instruments in a room", () => {
  it("reads each input within 2 dB (voice) and 3 dB (the rest) at the median of 20 seeded trials, and 4 dB at the 90th percentile", { timeout: 600000 }, () => {
    const errs: Record<Name, number[]> = { voice: [], keys: [], bass: [], kick: [] };
    for (let trial = 0; trial < 20; trial++) {
      const rng = testing.createRng(trial + 1);
      const gains = { voice: -2 + 4 * rng(), keys: -9 + 8 * rng(), bass: -9 + 8 * rng(), kick: -9 + 8 * rng() } as Record<Name, number>;
      const taught = teach(trial);
      const e = errors(taught, play(trial, gains));
      if (process.env["ETI_DEBUG"]) console.log(trial, JSON.stringify(gains), e.map((x) => x.toFixed(1)).join(" "));
      NAMES.forEach((n, i) => errs[n].push(Math.abs(e[i] as number)));
    }
    for (const n of NAMES) {
      const limit = n === "voice" ? 2 : 3;
      const summary = `${n}: median ${median(errs[n]).toFixed(2)}, p90 ${p90(errs[n]).toFixed(2)}`;
      console.log(summary);
      expect(median(errs[n]), summary).toBeLessThanOrEqual(limit);
      expect(p90(errs[n]), summary).toBeLessThanOrEqual(4);
    }
  });
});

describe("learning shapes", () => {
  it("is the same every time for the same recording", () => {
    const frames = analyse(testing.inRoom(testing.voice({ sampleRate: SR, seconds: 8, seed: 3 }), SR, ROOM_RT60, 1));
    expect(learnShapes(frames)).toEqual(learnShapes(frames));
    expect(RESIDUAL_TRUST).toBe(0.25);
  });
});
