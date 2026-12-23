// Runs the retrained ear off the main thread, apart from the recognition worker, so a phone that cannot
// keep up with one never slows the other. Audio arrives from its own tap on the mic.
import * as ort from "onnxruntime-web/wasm";
import wasmUrl from "onnxruntime-web/ort-wasm-simd-threaded.wasm?url";
import { WHOLE_EAR_RATE, WHOLE_EAR_SECONDS, createResampler, createWholeEar, parseWholeEarConfig, type OrtLike } from "@eti/ml";

export interface WholeEarInit {
  type: "init";
  inputRate: number;
  audio: MessagePort;
  modelUrl: string;
  configUrl: string;
}

export type WholeEarReply =
  | { type: "ready"; classes: string[]; thresholds: Record<string, number | null> }
  | { type: "scores"; scores: Float32Array; timeSeconds: number; inferMs: number }
  | { type: "failed"; message: string };

const scope = self as unknown as {
  onmessage: ((event: MessageEvent<WholeEarInit>) => void) | null;
  postMessage(message: WholeEarReply): void;
};

/** A reading every two seconds over the last ten: a part coming in shows within a few seconds. */
const EVERY_SECONDS = 2;

async function start({ inputRate, audio, modelUrl, configUrl }: WholeEarInit): Promise<void> {
  try {
    ort.env.wasm.wasmPaths = { wasm: wasmUrl };
    ort.env.wasm.numThreads = 1;
    const [modelResponse, configResponse] = await Promise.all([fetch(modelUrl), fetch(configUrl)]);
    if (!modelResponse.ok || !configResponse.ok) throw new Error(`The ear could not be loaded (${modelResponse.status}, ${configResponse.status}).`);
    const config = parseWholeEarConfig(await configResponse.json());
    const ear = await createWholeEar(ort as unknown as OrtLike, new Uint8Array(await modelResponse.arrayBuffer()), config);
    const resample = createResampler(inputRate, WHOLE_EAR_RATE);
    const window = new Float32Array(WHOLE_EAR_SECONDS * WHOLE_EAR_RATE);
    let filled = 0;
    let sinceReading = 0;
    let heard = 0;
    let busy = false;
    audio.onmessage = (message: MessageEvent<Float32Array>) => {
      const block = resample.push(message.data);
      if (block.length >= window.length) window.set(block.subarray(block.length - window.length));
      else {
        window.copyWithin(0, block.length);
        window.set(block, window.length - block.length);
      }
      filled = Math.min(window.length, filled + block.length);
      sinceReading += block.length;
      heard += block.length;
      if (busy || filled < window.length || sinceReading < EVERY_SECONDS * WHOLE_EAR_RATE) return;
      sinceReading = 0;
      busy = true;
      const started = performance.now();
      const at = heard / WHOLE_EAR_RATE;
      // The ear trained on clips at half of full scale at their peak, so each reading is brought to that level.
      const clip = window.slice();
      let peak = 0;
      for (const v of clip) peak = Math.max(peak, Math.abs(v));
      if (peak > 1e-6) for (let i = 0; i < clip.length; i++) clip[i] = ((clip[i] as number) / peak) * 0.5;
      ear
        .read(clip)
        .then((scores) => scope.postMessage({ type: "scores", scores, timeSeconds: at, inferMs: performance.now() - started }))
        .catch((error: unknown) => scope.postMessage({ type: "failed", message: error instanceof Error ? error.message : "The ear stopped." }))
        .finally(() => {
          busy = false;
        });
    };
    scope.postMessage({ type: "ready", classes: [...config.classes], thresholds: { ...config.thresholds } });
  } catch (error) {
    scope.postMessage({ type: "failed", message: error instanceof Error ? error.message : "The ear could not start." });
  }
}

scope.onmessage = (event) => {
  if (event.data.type === "init") void start(event.data);
};
