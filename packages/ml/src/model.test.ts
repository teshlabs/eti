import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { beforeAll, describe, expect, it } from "vitest";
import reference from "../fixtures/yamnet-reference.json";
import { PATCH_FRAMES, logMelFrames, patchAt } from "./frontend";
import { createRecogniser, type RecogFrame } from "./recognise";
import { createYamnetRunner, type OrtLike, type YamnetRunner } from "./runner";

/** Same formula as training/scripts/verify_yamnet.py. */
function referenceSignal(): Float32Array {
  const n = Math.floor(reference.sampleRate * reference.seconds);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / reference.sampleRate;
    const sweep = 0.3 * Math.sin(2 * Math.PI * (200 * t + 150 * t * t));
    let voiced = 0;
    for (let k = 1; k < 8; k++) voiced += Math.sin(2 * Math.PI * 220 * k * t) / k;
    const gate = 0.5 * (1 + Math.sin(2 * Math.PI * 3 * t));
    out[i] = sweep + 0.25 * voiced * gate;
  }
  return out;
}

const require = createRequire(import.meta.url);
let runner: YamnetRunner;

beforeAll(async () => {
  const ort = require("onnxruntime-web/wasm") as OrtLike & { env: { wasm: { numThreads: number } } };
  ort.env.wasm.numThreads = 1;
  const model = readFileSync(new URL("../../../apps/web/public/models/yamnet.onnx", import.meta.url));
  runner = await createYamnetRunner(ort, new Uint8Array(model));
}, 60_000);

describe("YAMNet in ONNX Runtime", () => {
  it("gives the same top classes and embedding as Google's TensorFlow model", async () => {
    const frames = logMelFrames(referenceSignal());
    const { scores, embeddings } = await runner.infer(patchAt(frames, 0), 1);
    const top = [...scores.slice(0, 521).keys()].sort((a, b) => (scores[b] as number) - (scores[a] as number)).slice(0, 5);
    expect(top).toEqual(reference.firstPatchTop5.map((t) => t.index));
    reference.firstPatchTop5.forEach((t) => expect(scores[t.index] as number).toBeCloseTo(t.score, 3));
    reference.firstPatchEmbeddingHead.forEach((v, i) => expect(embeddings[i] as number).toBeCloseTo(v, 3));
  });

  it("runs one patch well inside the 40 ms budget", async () => {
    const patch = patchAt(logMelFrames(referenceSignal()), 0);
    await runner.infer(patch, 1); // the first run compiles kernels
    const times: number[] = [];
    for (let i = 0; i < 15; i++) {
      const start = performance.now();
      await runner.infer(patch, 1);
      times.push(performance.now() - start);
    }
    times.sort((a, b) => a - b);
    const median = times[Math.floor(times.length / 2)] as number;
    // Docs/plan.md section 11: ML under 40 ms a frame. A CI machine is not a phone, so this is a ceiling for catching big regressions; the phone figure is a field check.
    expect(median).toBeLessThan(40);
  });

  it("recognises a stream and makes the first result about a second in", async () => {
    const got: RecogFrame[] = [];
    const rec = createRecogniser({ inputRate: 16000, infer: runner.infer, onFrame: (f) => got.push(f) });
    const signal = referenceSignal();
    for (let at = 0; at < signal.length; at += 1600) rec.push(signal.subarray(at, at + 1600));
    await rec.settle();
    expect(got.length).toBeGreaterThanOrEqual(1);
    const first = got[0] as RecogFrame;
    expect(first.timeSeconds).toBeGreaterThan(0.9);
    expect(first.timeSeconds).toBeLessThan(1.1);
    expect(first.scores.length).toBe(521);
    expect(first.embedding.length).toBe(1024);
    expect(PATCH_FRAMES).toBe(96);
    // The streamed first patch sees the same audio as the reference one, apart from the padding at the start.
    expect(first.scores[153] as number).toBeGreaterThan(0.05);
  });
});
