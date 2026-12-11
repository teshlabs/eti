import { describe, expect, it } from "vitest";
import { createRng, gaussian } from "../testing";
import { bandPower, estimateBalance, learnTemplate, normalise, powerToLevelDb, refineTemplate } from "./nmf";

/**
 * Synthetic mixes with known gains. Each source has a spectral shape; the room colours every source the
 * same way, and every frame carries random fluctuation, hiss and a congregation nobody taught Etí, so the
 * estimator has to cope with more than a clean sum.
 */

const CENTRES = Array.from({ length: 25 }, (_, i) => 50 * Math.pow(2, i / 3));
const octave = (a: number, b: number): number => Math.log2(a / b);
const bump = (hz: number, centre: number, width: number): number => Math.exp(-0.5 * Math.pow(octave(hz, centre) / width, 2));

const SHAPES: Record<string, (hz: number) => number> = {
  voice: (hz) => 1.0 * bump(hz, 300, 0.7) + 0.9 * bump(hz, 2500, 0.8),
  keys: (hz) => 0.8 * bump(hz, 400, 1.2) + 0.5 * bump(hz, 1500, 1.0),
  bass: (hz) => 1.0 * bump(hz, 90, 0.45) + 0.15 * bump(hz, 600, 0.6),
  kick: (hz) => 1.0 * bump(hz, 60, 0.35) + 0.12 * bump(hz, 3500, 0.5),
  guitar: (hz) => 0.9 * bump(hz, 700, 0.8) + 0.7 * bump(hz, 3000, 0.7),
};
const NAMES = ["voice", "keys", "bass", "kick", "guitar"] as const;
/** The same room coloration for every source, a few dB up and down. */
const ROOM = CENTRES.map((hz) => Math.pow(10, (4 * Math.sin(octave(hz, 50) * 1.3)) / 10));
const HISS = CENTRES.map((hz) => 1e-5 * Math.pow(hz / 1000, -0.7));
const CROWD = normalise(CENTRES.map((hz) => bump(hz, 800, 1.5)));

function sourcePower(name: string, gainDb: number): number[] {
  const shape = SHAPES[name] as (hz: number) => number;
  const raw = CENTRES.map((hz, k) => shape(hz) * (ROOM[k] as number));
  const shapeN = normalise(raw);
  return shapeN.map((s) => s * Math.pow(10, gainDb / 10));
}

/** One analysis frame in dB: the sum of sources, hiss and an optional crowd, each band fluctuating by a few dB. */
function frame(gains: Record<string, number>, rng: () => number, crowdDb = -200): number[] {
  const total = CENTRES.map((_, k) => {
    let p = HISS[k] as number;
    for (const [name, g] of Object.entries(gains)) p += sourcePower(name, g)[k] as number;
    p += (CROWD[k] as number) * Math.pow(10, crowdDb / 10);
    return p;
  });
  return total.map((p) => 10 * Math.log10(p * Math.exp(0.35 * gaussian(rng))));
}

/** Frames of one source alone, 8 seconds at ten a second, as the line check would record them. */
function aloneFrames(name: string, rng: () => number): number[][] {
  return Array.from({ length: 80 }, () => frame({ [name]: -20 }, rng));
}

/** What the line check keeps: a template per input, and the room's hiss from a few seconds of silence. */
function learnAll(rng: () => number, names: readonly string[] = NAMES): { templates: number[][]; noisePower: number[] } {
  const silence = Array.from({ length: 30 }, () => frame({}, rng));
  const noisePower = CENTRES.map((_, k) => silence.reduce((s, f) => s + bandPower(f)[k]! / silence.length, 0));
  const templates = names.map((n) => learnTemplate(aloneFrames(n, rng), { noisePower }));
  return { templates, noisePower };
}

/**
 * The last five seconds of live audio, fifty frames averaged in power. Balance moves slowly, and the
 * average takes out the band-to-band flutter of a single second, which is most of the error.
 */
function recent(gains: Record<string, number>, rng: () => number, crowdDb?: number): number[] {
  const frames = Array.from({ length: 50 }, () => bandPower(frame(gains, rng, crowdDb)));
  return CENTRES.map((_, k) => 10 * Math.log10(frames.reduce((s, f) => s + (f[k] as number), 0) / frames.length));
}

const ITERATIONS = 60;
/** Each input sits between 9 dB under the voice and 3 dB over it: how a band really sits behind a singer. */
const range = (mixes: () => number): number => -9 + mixes() * 12;

describe("balance from the room's spectrum", () => {
  const rng = createRng(2026);
  const four = ["voice", "keys", "bass", "kick"] as const;
  const { templates, noisePower } = learnAll(rng, four);
  const run = (levelsDb: number[], extra: object = {}) => estimateBalance(levelsDb, templates, 0, { iterations: ITERATIONS, noisePower, ...extra });

  it("finds each input's level within 2 dB for the voice and 3 dB for keys, bass and kick", () => {
    const mixes = createRng(7);
    for (let trial = 0; trial < 40; trial++) {
      const gains: Record<string, number> = { voice: -14 };
      for (const n of ["keys", "bass", "kick"]) gains[n] = -14 + range(mixes);
      const est = run(recent(gains, rng));
      // The voice is the reference, so its own level is checked on the absolute scale.
      expect(Math.abs((est.levelDb[0] as number) - -14), `voice trial ${trial}`).toBeLessThanOrEqual(2);
      four.forEach((name, i) => {
        if (name === "voice") return;
        const truth = (gains[name] as number) - (gains["voice"] as number);
        expect(Math.abs((est.relativeDb[i] as number) - truth), `${name} trial ${trial}`).toBeLessThanOrEqual(3);
      });
    }
  });

  it("holds those limits with a congregation nobody taught it, fifteen dB under the voice", () => {
    const mixes = createRng(11);
    for (let trial = 0; trial < 20; trial++) {
      const gains: Record<string, number> = { voice: -14, keys: -14 + range(mixes), bass: -14 + range(mixes), kick: -14 + range(mixes) };
      const est = run(recent(gains, rng, -29));
      expect(Math.abs((est.levelDb[0] as number) - -14), `voice trial ${trial}`).toBeLessThanOrEqual(2);
      for (const [i, name] of [[1, "keys"], [2, "bass"], [3, "kick"]] as const) {
        expect(Math.abs((est.relativeDb[i] as number) - ((gains[name] as number) + 14)), `${name} trial ${trial}`).toBeLessThanOrEqual(3);
      }
    }
  });

  it("with a fifth, overlapping input the estimates stay within 4 dB, which is why confidence is reported", () => {
    const five = learnAll(createRng(3), NAMES);
    const mixes = createRng(13);
    for (let trial = 0; trial < 20; trial++) {
      const gains: Record<string, number> = { voice: -14 };
      for (const n of ["keys", "bass", "kick", "guitar"]) gains[n] = -14 + range(mixes);
      const est = estimateBalance(recent(gains, rng), five.templates, 0, { iterations: 120, noisePower: five.noisePower });
      NAMES.forEach((name, i) => {
        if (name === "voice") return;
        expect(Math.abs((est.relativeDb[i] as number) - ((gains[name] as number) + 14)), `${name} trial ${trial}`).toBeLessThanOrEqual(4);
      });
    }
  });

  it("trusts a mix it was taught and distrusts one with a loud unknown sound in it", () => {
    const gains = { voice: -14, keys: -16, bass: -18, kick: -20 };
    const clean = run(recent(gains, rng));
    // A bright sound of a different shape, as loud as the voice: the templates cannot explain it.
    const strange = bandPower(recent(gains, rng)).map((p, k) => p + Math.pow(10, -14 / 10) * (k > 17 ? 0.25 : 0));
    const odd = run(strange.map((p) => 10 * Math.log10(p)));
    expect(clean.confidence).toBeGreaterThan(0.7);
    expect(odd.confidence).toBeLessThan(clean.confidence);
  });

  it("an input that is not playing reads as far below the voice", () => {
    const est = run(recent({ voice: -14, keys: -16 }, rng));
    expect(est.relativeDb[2] as number).toBeLessThan(-15);
    expect(est.relativeDb[3] as number).toBeLessThan(-15);
  });

  it("a warm start gives the same answer as a cold one, so a second of work can build on the last", () => {
    const v = recent({ voice: -14, keys: -16, bass: -18, kick: -20 }, rng);
    const cold = run(v, { iterations: 300 });
    const warm = run(v, { iterations: 300, warmStart: cold.weights });
    cold.weights.forEach((w, i) => expect(Math.abs(powerToLevelDb(w) - powerToLevelDb(warm.weights[i] as number))).toBeLessThan(0.1));
  });
});

describe("learning a template", () => {
  it("is the mean shape in power and sums to one", () => {
    const t = learnTemplate([[-30, -20, -30], [-30, -20, -30]]);
    expect(t.reduce((s, x) => s + x, 0)).toBeCloseTo(1, 12);
    expect(t[1]).toBeGreaterThan(0.8);
  });

  it("takes the room's hiss out of the shape", () => {
    const noisePower = [1e-4, 1e-4, 1e-4];
    const frames = [[-30, -30, -30]];
    // All three bands are 1e-3; the hiss is a tenth of that in each, so the shape stays flat but is not dominated by it.
    const plain = learnTemplate(frames);
    expect(plain[0]).toBeCloseTo(1 / 3, 9);
    const peaky = learnTemplate([[-30, -20, -30]], { noisePower });
    expect(peaky[1]).toBeGreaterThan(plain[1] as number);
  });

  it("refuses to learn from nothing", () => {
    expect(() => learnTemplate([])).toThrow(RangeError);
    expect(() => normalise([0, 0])).toThrow(RangeError);
  });
});

describe("learning from the volunteer's own moves", () => {
  it("moves a template toward the truth with each move, and not past it", () => {
    const rng = createRng(99);
    // Tonight the keys sound brighter than they did at the line check.
    const truth = normalise(CENTRES.map((hz, k) => (SHAPES["keys"] as (hz: number) => number)(hz) * (ROOM[k] as number) * (1 + hz / 3000)));
    const taught = normalise(CENTRES.map((hz, k) => (SHAPES["keys"] as (hz: number) => number)(hz) * (ROOM[k] as number)));
    const distance = (a: readonly number[]): number => a.reduce((s, x, k) => s + Math.abs(x - (truth[k] as number)), 0);
    let current = taught;
    const startDistance = distance(current);
    for (let move = 0; move < 12; move++) {
      // The rest of the mix, then the keys turned down by 3 dB: before and after, each a second of average.
      const rest = CENTRES.map((_, k) => 2e-3 * (0.6 + 0.4 * rng()) * (k % 5 === 0 ? 2 : 1));
      const keys = truth.map((s) => s * 5e-3);
      const before = rest.map((r, k) => r + (keys[k] as number));
      const after = rest.map((r, k) => r + (keys[k] as number) * Math.pow(10, -3 / 10));
      current = refineTemplate(current, before, after, -3);
    }
    expect(distance(current)).toBeLessThan(startDistance * 0.6);
    expect(current.reduce((s, x) => s + x, 0)).toBeCloseTo(1, 9);
  });

  it("ignores a move too small to measure and bands that did not change", () => {
    const t = normalise([1, 2, 3, 2, 1]);
    expect(refineTemplate(t, [1, 1, 1, 1, 1], [1, 1, 1, 1, 1], -0.2)).toEqual(t);
    expect(refineTemplate(t, [1, 1, 1, 1, 1], [1, 1, 1, 1, 1], -3)).toEqual(t);
  });
});

describe("speed", () => {
  it("one update a second costs under 5% of real time, and in practice far less", () => {
    const rng = createRng(5);
    const { templates, noisePower } = learnAll(rng);
    const second = recent({ voice: -14, keys: -16, bass: -18, kick: -20, guitar: -17 }, rng);
    let warm: number[] | undefined;
    const runs = 300;
    const start = Date.now();
    for (let i = 0; i < runs; i++) warm = estimateBalance(second, templates, 0, { warmStart: warm, iterations: ITERATIONS, noisePower }).weights;
    const perUpdateMs = (Date.now() - start) / runs;
    // 5% of a second is 50 ms. A phone core is several times slower than a build machine, so the test asks for a tenth of that.
    expect(perUpdateMs).toBeLessThan(5);
  });
});
