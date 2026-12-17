// Times the two recognition ears on this phone, off the main thread, the way Live runs them:
// ONNX Runtime Web, wasm, one thread. Silence in, because only the time matters here.
import * as ort from "onnxruntime-web/wasm";
import wasmUrl from "onnxruntime-web/ort-wasm-simd-threaded.wasm?url";
import { createEfficientAtEar, createYamnetRunner, EFFICIENTAT_WINDOW, type OrtLike } from "@eti/ml";
import { median } from "./lib/self-test";

export interface EarTestRequest {
  type: "run";
  yamnetUrl: string;
  secondEarUrl: string;
  runs: number;
}

export interface EarTiming {
  name: string;
  /** Milliseconds to fetch the file and build the session. */
  loadMs: number;
  /** Median milliseconds for one window, after one run that compiles the kernels. */
  medianMs: number;
}

export type EarTestReply = { type: "done"; ears: EarTiming[] } | { type: "failed"; message: string };

const scope = self as unknown as { onmessage: ((e: MessageEvent<EarTestRequest>) => void) | null; postMessage(m: EarTestReply): void };

async function fetchModel(url: string): Promise<Uint8Array> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url} could not be loaded (${response.status}).`);
  return new Uint8Array(await response.arrayBuffer());
}

async function time(run: () => Promise<unknown>, runs: number): Promise<number> {
  await run();
  const times: number[] = [];
  for (let i = 0; i < runs; i++) {
    const started = performance.now();
    await run();
    times.push(performance.now() - started);
  }
  return median(times);
}

scope.onmessage = (event) => {
  const { yamnetUrl, secondEarUrl, runs } = event.data;
  void (async () => {
    try {
      ort.env.wasm.wasmPaths = { wasm: wasmUrl };
      ort.env.wasm.numThreads = 1;
      const ears: EarTiming[] = [];
      let started = performance.now();
      const yamnet = await createYamnetRunner(ort as unknown as OrtLike, await fetchModel(yamnetUrl));
      const yamnetLoad = performance.now() - started;
      const patch = new Float32Array(96 * 64);
      ears.push({ name: "YAMNet", loadMs: yamnetLoad, medianMs: await time(() => yamnet.infer(patch, 1), runs) });
      started = performance.now();
      const second = await createEfficientAtEar(ort as unknown as OrtLike, await fetchModel(secondEarUrl));
      const secondLoad = performance.now() - started;
      const window = new Float32Array(EFFICIENTAT_WINDOW);
      ears.push({ name: "EfficientAT mn10", loadMs: secondLoad, medianMs: await time(() => second.embed(window), runs) });
      scope.postMessage({ type: "done", ears });
    } catch (error) {
      scope.postMessage({ type: "failed", message: error instanceof Error ? error.message : "The ear test could not run." });
    }
  })();
};
