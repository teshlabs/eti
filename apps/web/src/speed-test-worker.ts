import * as ort from "onnxruntime-web/wasm";
import wasmUrl from "onnxruntime-web/ort-wasm-simd-threaded.wasm?url";

/**
 * Times candidate splitters on this phone, the way the app would run them: in a worker, on one thread, on the
 * last few seconds of sound. Inputs are noise of the right shape, since the time does not depend on the sound.
 */

export type SpeedModel = { name: string; url: string; input: string; shape: number[]; runs: number; partsPerUpdate: number };
export type SpeedResult = { name: string; bytes: number; loadMs: number; firstMs: number; medianMs: number; updateMs: number };

const scope = self as unknown as { postMessage(message: unknown): void; onmessage: ((event: MessageEvent) => void) | null };

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? (sorted[mid] as number) : ((sorted[mid - 1] as number) + (sorted[mid] as number)) / 2;
}

async function time(model: SpeedModel): Promise<SpeedResult> {
  const started = performance.now();
  const response = await fetch(model.url, { cache: "no-store" });
  if (!response.ok) throw new Error(`${model.name} could not be loaded (${response.status}).`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  const session = await ort.InferenceSession.create(bytes, { executionProviders: ["wasm"], graphOptimizationLevel: "all" });
  const loadMs = performance.now() - started;
  const size = model.shape.reduce((a, b) => a * b, 1);
  const data = new Float32Array(size);
  for (let i = 0; i < size; i++) data[i] = Math.random();
  const feeds = { [model.input]: new ort.Tensor("float32", data, model.shape) };
  let at = performance.now();
  await session.run(feeds);
  const firstMs = performance.now() - at;
  const times: number[] = [];
  for (let i = 0; i < model.runs; i++) {
    at = performance.now();
    await session.run(feeds);
    times.push(performance.now() - at);
    scope.postMessage({ type: "progress", name: model.name, done: i + 1, of: model.runs });
  }
  await session.release();
  const medianMs = median(times);
  return { name: model.name, bytes: bytes.length, loadMs, firstMs, medianMs, updateMs: medianMs * model.partsPerUpdate };
}

scope.onmessage = async (event: MessageEvent) => {
  const { models } = event.data as { models: SpeedModel[] };
  ort.env.wasm.wasmPaths = { wasm: wasmUrl };
  // One thread, as in the app: the page is not cross-origin isolated.
  ort.env.wasm.numThreads = 1;
  try {
    for (const model of models) scope.postMessage({ type: "result", result: await time(model) });
    scope.postMessage({ type: "done" });
  } catch (error) {
    scope.postMessage({ type: "error", message: error instanceof Error ? error.message : String(error) });
  }
};
