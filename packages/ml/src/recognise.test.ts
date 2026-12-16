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
