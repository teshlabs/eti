import { describe, expect, it } from "vitest";
import { CLASS_COUNT, EMBEDDING_SIZE, createRecogniser, type Infer, type RecogFrame } from "./recognise";
import type { LiveCalibration } from "./live-fusion";
import { classIndex } from "./classes";
import { instrumentNode } from "./instruments";

// A model that always hears the same thing, so the test is about what the recogniser does with it.
// `heard` is the YAMNet class it is sure of; music by default, so the room gate lets the reading through.
const infer = (embeddingFirst: number, heard: string | null = "Music"): Infer => async (_patches, count) => {
  const embeddings = new Float32Array(count * EMBEDDING_SIZE);
  embeddings[0] = embeddingFirst;
  const scores = new Float32Array(count * CLASS_COUNT);
  if (heard) scores[classIndex(heard)] = 1;
  return { scores, embeddings };
};

const cal: LiveCalibration = {
  bench: "test",
  entries: { kick: { fusedAt: 0.6 } },
  head: { ids: ["kick"], weights: [[8, ...new Array<number>(EMBEDDING_SIZE - 1).fill(0)]], bias: [-4] },
};

async function run(options: { calibration?: LiveCalibration; first: number; heard?: string | null; roomGate?: boolean }): Promise<RecogFrame[]> {
  const got: RecogFrame[] = [];
  const rec = createRecogniser({
    inputRate: 16000,
    infer: infer(options.first, options.heard === undefined ? "Music" : options.heard),
    onFrame: (f) => got.push(f),
    ...(options.calibration ? { calibration: options.calibration } : {}),
    ...(options.roomGate === undefined ? {} : { roomGate: options.roomGate }),
  });
  const silence = new Float32Array(1600);
  for (let i = 0; i < 60; i++) {
    rec.push(silence);
    await rec.settle();
  }
  return got;
}

describe("the live recogniser with a calibration", () => {
  it("reads the instrument frame through fusion when it has one", async () => {
    const frames = await run({ calibration: cal, first: 1 });
    expect(frames.length).toBeGreaterThan(3);
    const last = frames[frames.length - 1] as RecogFrame;
    expect(last.instrumentFrame.playing.map((d) => d.id)).toContain("kick");
    expect(last.instrumentFrame.playing.find((d) => d.id === "kick")?.calibrated).toBe(true);
  });
  it("says nothing the head is not sure of", async () => {
    const frames = await run({ calibration: cal, first: 0 });
    expect(frames.every((f) => f.instrumentFrame.playing.length === 0)).toBe(true);
  });
  it("behaves exactly as before when there is no calibration", async () => {
    const frames = await run({ first: 1 });
    expect(frames.every((f) => f.instrumentFrame.playing.every((d) => !d.calibrated))).toBe(true);
  });
});

describe("the room gate", () => {
  // The bug Daniel met at 5 am: a head that is sure of an instrument whatever it hears. Here the head
  // claims kick on every frame, as the round 3 head claimed keys, and the room holds no music.
  it("names nothing when the room holds only silence", async () => {
    const frames = await run({ calibration: cal, first: 1, heard: "Silence" });
    expect(frames.every((f) => f.instrumentFrame.playing.length === 0)).toBe(true);
    expect(frames[frames.length - 1]?.instrumentFrame.heard).toBe("silence");
    expect(frames[frames.length - 1]?.activity.activity).toBe("silence");
  });
  it("names nothing in an engine's noise, and calls it room noise", async () => {
    const frames = await run({ calibration: cal, first: 1, heard: "Engine" });
    expect(frames.every((f) => f.instrumentFrame.playing.length === 0)).toBe(true);
    expect(frames[frames.length - 1]?.instrumentFrame.heard).toBe("room-noise");
  });
  it("names no instrument over plain speech, only the voice", async () => {
    const frames = await run({ calibration: cal, first: 1, heard: "Speech" });
    expect(frames.every((f) => f.instrumentFrame.playing.every((d) => instrumentNode(d.id)?.family === "voices"))).toBe(true);
    expect(frames[frames.length - 1]?.instrumentFrame.playing.map((d) => d.id)).toEqual(["speech"]);
    expect(frames[frames.length - 1]?.instrumentFrame.heard).toBe("speech");
  });
  it("lets the reading through once there is music", async () => {
    const frames = await run({ calibration: cal, first: 1, heard: "Music" });
    expect(frames[frames.length - 1]?.instrumentFrame.playing.map((d) => d.id)).toContain("kick");
    expect(frames[frames.length - 1]?.instrumentFrame.heard).toBe("music");
  });
  it("switched off, gives the reading exactly as before the gate", async () => {
    const frames = await run({ calibration: cal, first: 1, heard: "Silence", roomGate: false });
    expect(frames[frames.length - 1]?.instrumentFrame.playing.map((d) => d.id)).toContain("kick");
    expect(frames[frames.length - 1]?.instrumentFrame.heard).toBeUndefined();
  });
});

describe("a second ear for the head", () => {
  // One-input head: claims shaker when the second ear's first number is 1.
  const head = {
    meta: { format: "eti-mlp-head" as const, version: 1 as const, ear: "mn04", ids: ["shaker"], embedding: 1, hidden: 1, context: 2, platt: {}, thresholds: { shaker: 0.5 } },
    mean: new Float32Array(2),
    std: new Float32Array([1, 1]),
    w1: new Float32Array([1, 0]),
    b1: new Float32Array([0]),
    w2: new Float32Array([4]),
    b2: new Float32Array([-2]),
  };

  it("feeds the head its own ear's embedding, on a window scaled as the bench scaled it", async () => {
    const windows: Float32Array[] = [];
    const got: RecogFrame[] = [];
    const rec = createRecogniser({
      inputRate: 16000,
      infer: infer(0),
      calibration: { bench: "test", entries: {} },
      head,
      secondEar: { rate: 32000, window: 30720, embed: async (w) => (windows.push(w), new Float32Array([1])) },
      onFrame: (f) => got.push(f),
    });
    const tone = new Float32Array(1600).map((_, i) => 0.01 * Math.sin((2 * Math.PI * 440 * i) / 16000));
    for (let i = 0; i < 60; i++) {
      rec.push(tone);
      await rec.settle();
    }
    expect(windows.length).toBe(got.length);
    expect(windows[0]?.length).toBe(30720);
    const last = windows[windows.length - 1] as Float32Array;
    expect(Math.max(...last.map(Math.abs))).toBeCloseTo(0.5, 2);
    expect(got[got.length - 1]?.instrumentFrame.playing.map((d) => d.id)).toEqual(["shaker"]);
  });
});

describe("level match", () => {
  async function patches(amplitude: number, levelMatch: boolean): Promise<Float32Array[]> {
    const seen: Float32Array[] = [];
    const rec = createRecogniser({
      inputRate: 16000,
      levelMatch,
      infer: async (p) => {
        seen.push(p.slice());
        return { scores: new Float32Array(CLASS_COUNT), embeddings: new Float32Array(EMBEDDING_SIZE) };
      },
      onFrame: () => undefined,
    });
    // A chord of three tones for 4 s, so the patches have a shape to compare.
    const x = new Float32Array(16000 * 4);
    for (let i = 0; i < x.length; i++) x[i] = (amplitude / 3) * (Math.sin((2 * Math.PI * 220 * i) / 16000) + Math.sin((2 * Math.PI * 277 * i) / 16000) + Math.sin((2 * Math.PI * 330 * i) / 16000));
    for (let i = 0; i < x.length; i += 1600) {
      rec.push(x.subarray(i, i + 1600));
      await rec.settle();
    }
    return seen;
  }

  const maxDiff = (a: Float32Array, b: Float32Array): number => {
    let d = 0;
    for (let i = 0; i < a.length; i++) d = Math.max(d, Math.abs((a[i] as number) - (b[i] as number)));
    return d;
  };

  it("hears a band 30 dB down as it hears the same band at full level", async () => {
    const loud = await patches(0.5, true);
    const quiet = await patches(0.5 * 10 ** (-30 / 20), true);
    // Log-mel values: the two land within a small fraction of a unit of each other.
    expect(maxDiff(loud.at(-1) as Float32Array, quiet.at(-1) as Float32Array)).toBeLessThan(0.05);
  });

  it("is off unless asked for, so a quiet band reads differently from a loud one", async () => {
    const loud = await patches(0.5, false);
    const quiet = await patches(0.5 * 10 ** (-30 / 20), false);
    expect(maxDiff(loud.at(-1) as Float32Array, quiet.at(-1) as Float32Array)).toBeGreaterThan(3);
  });

  it("lifts silence by no more than 30 dB", async () => {
    const quiet = await patches(1e-4, true);
    const raw = await patches(1e-4, false);
    const lift = Math.max(...Array.from(quiet.at(-1) as Float32Array)) - Math.max(...Array.from(raw.at(-1) as Float32Array));
    expect(lift).toBeLessThanOrEqual(Math.log(32 * 32) + 0.01);
  });
});
