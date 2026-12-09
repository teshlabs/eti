// Runs YAMNet off the main thread. Audio arrives from the tap worklet on its own port, so
// the page and the audio thread never wait on the model.
import * as ort from "onnxruntime-web/wasm";
import wasmUrl from "onnxruntime-web/ort-wasm-simd-threaded.wasm?url";
import {
  createRecogniser,
  createYamnetRunner,
  type InstrumentReading,
  type MomentScores,
  type OrtLike,
  type RhythmFeatures,
} from "@eti/ml";

export interface MlInit {
  type: "init";
  inputRate: number;
  audio: MessagePort;
  modelUrl: string;
}

/** What the page needs from one result. The 521 scores and the embedding stay in the worker. */
export interface MlSummary {
  timeSeconds: number;
  moment: MomentScores;
  instruments: InstrumentReading[];
  features: RhythmFeatures;
  inferMs: number;
  dropped: number;
}

export type MlReply =
  | { type: "ready" }
  | { type: "result"; summary: MlSummary }
  | { type: "failed"; message: string };

const scope = self as unknown as {
  onmessage: ((event: MessageEvent<MlInit>) => void) | null;
  postMessage(message: MlReply): void;
};

scope.onmessage = (event) => {
  if (event.data.type !== "init") return;
  void start(event.data);
};

async function start({ inputRate, audio, modelUrl }: MlInit): Promise<void> {
  try {
    ort.env.wasm.wasmPaths = { wasm: wasmUrl };
    // One thread: the page is not cross-origin isolated, and the model is small enough for it.
    ort.env.wasm.numThreads = 1;
    const response = await fetch(modelUrl);
    if (!response.ok) throw new Error(`The recognition model could not be loaded (${response.status}).`);
    const model = new Uint8Array(await response.arrayBuffer());
    const runner = await createYamnetRunner(ort as unknown as OrtLike, model);
    const recogniser = createRecogniser({
      inputRate,
      infer: runner.infer,
      now: () => performance.now(),
      onFrame: (frame) =>
        scope.postMessage({
          type: "result",
          summary: {
            timeSeconds: frame.timeSeconds,
            moment: frame.moment,
            instruments: frame.instruments,
            features: frame.features,
            inferMs: frame.inferMs,
            dropped: recogniser.dropped(),
          },
        }),
      onError: (error) => scope.postMessage({ type: "failed", message: error instanceof Error ? error.message : "The model stopped." }),
    });
    audio.onmessage = (message: MessageEvent<Float32Array>) => recogniser.push(message.data);
    scope.postMessage({ type: "ready" });
  } catch (error) {
    scope.postMessage({ type: "failed", message: error instanceof Error ? error.message : "Recognition could not start." });
  }
}
