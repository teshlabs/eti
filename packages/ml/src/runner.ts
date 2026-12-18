import type { Infer } from "./recognise";

/**
 * Runs the YAMNet ONNX file. ONNX Runtime is passed in, not imported, because the browser
 * worker, Node tests and the replay tool each load a different build of it.
 */

interface OrtTensorLike {
  readonly data: unknown;
}
export interface OrtLike {
  InferenceSession: {
    create(model: Uint8Array, options?: { executionProviders?: string[]; graphOptimizationLevel?: string }): Promise<{
      run(feeds: Record<string, OrtTensorLike>): Promise<Record<string, OrtTensorLike>>;
      release(): Promise<void>;
    }>;
  };
  Tensor: new (type: "float32", data: Float32Array, dims: readonly number[]) => OrtTensorLike;
}

export interface YamnetRunner {
  infer: Infer;
  dispose(): Promise<void>;
}

export async function createYamnetRunner(ort: OrtLike, model: Uint8Array): Promise<YamnetRunner> {
  const session = await ort.InferenceSession.create(model, { executionProviders: ["wasm"], graphOptimizationLevel: "all" });
  return {
    async infer(patches, count) {
      const output = await session.run({ patches: new ort.Tensor("float32", patches, [count, 96, 64]) });
      const scores = output["scores"]?.data;
      const embeddings = output["embeddings"]?.data;
      if (!(scores instanceof Float32Array) || !(embeddings instanceof Float32Array)) throw new Error("The model did not return scores and embeddings");
      return { scores, embeddings };
    },
    dispose: () => session.release(),
  };
}

/** EfficientAT's input: 0.96 s of raw audio at 32 kHz, the window YAMNet's patch covers. */
export const EFFICIENTAT_RATE = 32000;
export const EFFICIENTAT_WINDOW = 30720;

/**
 * Runs an EfficientAT ONNX file (mn04, mn05 or mn10, MIT licensed) as the head's second ear. Only the
 * embedding is used: the moments and the round 2 rules keep reading YAMNet.
 */
export async function createEfficientAtEar(ort: OrtLike, model: Uint8Array): Promise<{ rate: number; window: number; embed(window: Float32Array): Promise<Float32Array>; dispose(): Promise<void> }> {
  const session = await ort.InferenceSession.create(model, { executionProviders: ["wasm"], graphOptimizationLevel: "all" });
  return {
    rate: EFFICIENTAT_RATE,
    window: EFFICIENTAT_WINDOW,
    async embed(window) {
      const output = await session.run({ audio: new ort.Tensor("float32", window, [1, EFFICIENTAT_WINDOW]) });
      const embeddings = output["embeddings"]?.data;
      if (!(embeddings instanceof Float32Array)) throw new Error("The second ear did not return embeddings");
      return embeddings;
    },
    dispose: () => session.release(),
  };
}

/** docs/plan.md section 11: ML under 40 ms a frame on a mid-range Android. */
export const ML_BUDGET_MS = 40;

/**
 * Whether both ears together fit the budget on this device, from timed warm-up runs (milliseconds
 * per patch, YAMNet and the second ear together). The median is used so one slow run (a garbage
 * collection, a tab switch) does not decide it. Too few runs to tell counts as not fitting.
 */
export function fitsBudget(times: readonly number[], budgetMs = ML_BUDGET_MS): boolean {
  if (times.length < 3) return false;
  const sorted = [...times].sort((a, b) => a - b);
  return (sorted[Math.floor(sorted.length / 2)] as number) < budgetMs;
}

/**
 * The second ear adds about 130 MB of model memory (training/scripts/ear_memory.cjs). A phone that says
 * it has under 4 GB keeps to YAMNet alone; a browser that does not say is judged by speed only.
 */
export const SECOND_EAR_MIN_DEVICE_GB = 4;
export function memoryAllowsSecondEar(deviceMemoryGb: number | undefined): boolean {
  return deviceMemoryGb === undefined || deviceMemoryGb >= SECOND_EAR_MIN_DEVICE_GB;
}

/**
 * Round 4's music head file for the ear the church head runs on: the given file is the second ear's
 * (EfficientAT), and its "-yamnet" twin is YAMNet's. No ear: no music head.
 */
export function musicHeadFor(url: string, ear: string | null): string | undefined {
  if (ear === null) return undefined;
  return ear === "yamnet" ? url.replace(/\.json$/, "-yamnet.json") : url;
}
