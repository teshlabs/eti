import { describe, expect, it } from "vitest";
import { CLASS_COUNT, EMBEDDING_SIZE, createRecogniser, type Infer, type RecogFrame } from "./recognise";
import type { LiveCalibration } from "./live-fusion";

// A model that always hears the same thing, so the test is about what the recogniser does with it.
const infer = (embeddingFirst: number): Infer => async (_patches, count) => {
  const embeddings = new Float32Array(count * EMBEDDING_SIZE);
  embeddings[0] = embeddingFirst;
  return { scores: new Float32Array(count * CLASS_COUNT), embeddings };
};

const cal: LiveCalibration = {
  bench: "test",
  entries: { kick: { fusedAt: 0.6 } },
  head: { ids: ["kick"], weights: [[8, ...new Array<number>(EMBEDDING_SIZE - 1).fill(0)]], bias: [-4] },
};

async function run(options: { calibration?: LiveCalibration; first: number }): Promise<RecogFrame[]> {
  const got: RecogFrame[] = [];
  const rec = createRecogniser({ inputRate: 16000, infer: infer(options.first), onFrame: (f) => got.push(f), ...(options.calibration ? { calibration: options.calibration } : {}) });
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
