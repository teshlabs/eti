// Runs YAMNet off the main thread. Audio arrives from the tap worklet on its own port, so
// the page and the audio thread never wait on the model.
import * as ort from "onnxruntime-web/wasm";
import wasmUrl from "onnxruntime-web/ort-wasm-simd-threaded.wasm?url";
import {
  createRecogniser,
  createYamnetRunner,
  EMBEDDING_SIZE,
  parseMlpHead,
  type InstrumentFrame,
  type InstrumentReading,
  type LiveCalibration,
  type MomentScores,
  type MlpHead,
  type MlpHeadMeta,
  type OrtLike,
  type RhythmFeatures,
} from "@eti/ml";

export interface MlInit {
  type: "init";
  inputRate: number;
  audio: MessagePort;
  modelUrl: string;
  /** What Etí Church Bench measured. Optional: without it the recogniser reads with the provisional rules. */
  calibrationUrl?: string;
  /** Round 3's trained head (JSON beside a .bin of weights). Absent: the round 2 reading, unchanged. */
  headUrl?: string;
}

/** What the page needs from one result. The 521 scores and the embedding stay in the worker. */
export interface MlSummary {
  timeSeconds: number;
  moment: MomentScores;
  instruments: InstrumentReading[];
  /** The church instrument contract: fused with the trained head and calibration when the file loaded. */
  instrumentFrame: InstrumentFrame;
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

/** The calibration is an improvement, never a requirement: any failure to get it leaves the rules reading. */
async function loadCalibration(url: string | undefined): Promise<LiveCalibration | undefined> {
  if (!url) return undefined;
  try {
    const response = await fetch(url);
    if (!response.ok) return undefined;
    const parsed = (await response.json()) as LiveCalibration;
    return parsed && typeof parsed === "object" && parsed.entries ? parsed : undefined;
  } catch {
    return undefined;
  }
}

/** Like the calibration, the head is optional: a missing, stale or mismatched file falls back to the round 2 reading. */
async function loadHead(url: string | undefined): Promise<MlpHead | undefined> {
  if (!url) return undefined;
  try {
    const metaResponse = await fetch(url);
    if (!metaResponse.ok) return undefined;
    const meta = (await metaResponse.json()) as MlpHeadMeta & { weights?: string };
    if (meta.ear !== "yamnet" || meta.embedding !== EMBEDDING_SIZE) return undefined;
    const weights = await fetch(new URL(meta.weights ?? url.replace(/\.json$/, ".bin"), new URL(url, self.location.href)).href);
    if (!weights.ok) return undefined;
    return parseMlpHead(meta, await weights.arrayBuffer());
  } catch {
    return undefined;
  }
}

async function start({ inputRate, audio, modelUrl, calibrationUrl, headUrl }: MlInit): Promise<void> {
  try {
    ort.env.wasm.wasmPaths = { wasm: wasmUrl };
    // One thread: the page is not cross-origin isolated, and the model is small enough for it.
    ort.env.wasm.numThreads = 1;
    const response = await fetch(modelUrl);
    if (!response.ok) throw new Error(`The recognition model could not be loaded (${response.status}).`);
    const model = new Uint8Array(await response.arrayBuffer());
    const runner = await createYamnetRunner(ort as unknown as OrtLike, model);
    const calibration = await loadCalibration(calibrationUrl);
    const head = calibration ? await loadHead(headUrl) : undefined;
    const recogniser = createRecogniser({
      inputRate,
      infer: runner.infer,
      now: () => performance.now(),
      ...(calibration ? { calibration } : {}),
      ...(head ? { head, physicsCutoff: head.meta.physicsCutoff ?? null } : {}),
      onFrame: (frame) =>
        scope.postMessage({
          type: "result",
          summary: {
            timeSeconds: frame.timeSeconds,
            moment: frame.moment,
            instruments: frame.instruments,
            instrumentFrame: frame.instrumentFrame,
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
