// Runs YAMNet off the main thread. Audio arrives from the tap worklet on its own port, so
// the page and the audio thread never wait on the model.
import * as ort from "onnxruntime-web/wasm";
import wasmUrl from "onnxruntime-web/ort-wasm-simd-threaded.wasm?url";
import {
  createEfficientAtEar,
  createRecogniser,
  createYamnetRunner,
  fitsBudget,
  memoryAllowsSecondEar,
  musicHeadFor,
  EFFICIENTAT_WINDOW,
  EMBEDDING_SIZE,
  parseMlpHead,
  parseRealRules,
  withRealRules,
  type InstrumentFrame,
  type InstrumentReading,
  type LiveCalibration,
  type MomentScores,
  type MlpHead,
  type MlpHeadMeta,
  type OrtLike,
  type RealRules,
  type RhythmFeatures,
  type SecondEar,
} from "@eti/ml";

/** Ears the head may be trained on besides YAMNet, with their embedding sizes. The file sits beside yamnet.onnx. */
const SECOND_EARS: Record<string, number> = { mn04: 384, mn05: 480, mn10: 960 };

export interface MlInit {
  type: "init";
  inputRate: number;
  audio: MessagePort;
  modelUrl: string;
  /** What Etí Church Bench measured. Optional: without it the recogniser reads with the provisional rules. */
  calibrationUrl?: string;
  /** Round 3's trained head (JSON beside a .bin of weights). Absent: the round 2 reading, unchanged. */
  headUrl?: string;
  /** A head on YAMNet's own embedding, used when the main head's second ear is too slow on this phone. */
  fallbackHeadUrl?: string;
  /**
   * Round 4's music head. The worker loads the one on the ear the church head ended up on: this file for
   * the second ear, its "-yamnet" twin for YAMNet. Missing or mismatched: the round 3 reading, unchanged.
   */
  musicHeadUrl?: string;
  /**
   * Round 5: entries handed from the trained head to YAMNet's own classes, at bars measured on real songs
   * through a church (real-rules.json). Missing or broken: round 3, unchanged.
   */
  rulesUrl?: string;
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
    const size = meta.ear === "yamnet" ? EMBEDDING_SIZE : SECOND_EARS[meta.ear];
    if (size === undefined || meta.embedding !== size) return undefined;
    const weights = await fetch(new URL(meta.weights ?? url.replace(/\.json$/, ".bin"), new URL(url, self.location.href)).href);
    if (!weights.ok) return undefined;
    return parseMlpHead(meta, await weights.arrayBuffer());
  } catch {
    return undefined;
  }
}

/** The head's own ear, when it is not YAMNet. Any failure drops the head, so the round 2 reading runs instead. */
async function loadSecondEar(head: MlpHead, headUrl: string): Promise<SecondEar | null | undefined> {
  if (head.meta.ear === "yamnet") return null;
  try {
    const response = await fetch(new URL(`${head.meta.ear}.onnx`, new URL(headUrl, self.location.href)).href);
    if (!response.ok) return undefined;
    return await createEfficientAtEar(ort as unknown as OrtLike, new Uint8Array(await response.arrayBuffer()));
  } catch {
    return undefined;
  }
}

/** Times YAMNet and the second ear together on silence, after one run that compiles the kernels. */
async function timeBothEars(infer: (patches: Float32Array, count: number) => Promise<unknown>, ear: SecondEar): Promise<number[]> {
  const patch = new Float32Array(96 * 64);
  const window = new Float32Array(EFFICIENTAT_WINDOW);
  await Promise.all([infer(patch, 1), ear.embed(window)]);
  const times: number[] = [];
  for (let i = 0; i < 7; i++) {
    const started = performance.now();
    await Promise.all([infer(patch, 1), ear.embed(window)]);
    times.push(performance.now() - started);
  }
  return times;
}

/** Like the calibration, optional: any failure leaves round 3 as it is. */
async function loadRealRules(url: string | undefined): Promise<RealRules | null> {
  if (!url) return null;
  try {
    const response = await fetch(url);
    return response.ok ? parseRealRules(await response.json()) : null;
  } catch {
    return null;
  }
}

async function start({ inputRate, audio, modelUrl, calibrationUrl, headUrl, fallbackHeadUrl, musicHeadUrl, rulesUrl }: MlInit): Promise<void> {
  try {
    ort.env.wasm.wasmPaths = { wasm: wasmUrl };
    // One thread: the page is not cross-origin isolated, and the model is small enough for it.
    ort.env.wasm.numThreads = 1;
    const response = await fetch(modelUrl);
    if (!response.ok) throw new Error(`The recognition model could not be loaded (${response.status}).`);
    const model = new Uint8Array(await response.arrayBuffer());
    const runner = await createYamnetRunner(ort as unknown as OrtLike, model);
    let calibration = await loadCalibration(calibrationUrl);
    let head = calibration ? await loadHead(headUrl) : undefined;
    const deviceMemory = (self.navigator as Navigator & { deviceMemory?: number }).deviceMemory;
    let secondEar = head && headUrl && (head.meta.ear === "yamnet" || memoryAllowsSecondEar(deviceMemory)) ? await loadSecondEar(head, headUrl) : undefined;
    // The budget is on this phone, not on the bench machine: if both ears together are too slow here,
    // the YAMNet head runs instead, so the model never falls behind the room.
    if (secondEar && !fitsBudget(await timeBothEars(runner.infer, secondEar))) secondEar = undefined;
    if (secondEar === undefined) {
      head = calibration && fallbackHeadUrl ? await loadHead(fallbackHeadUrl) : undefined;
      if (head && head.meta.ear !== "yamnet") head = undefined;
      secondEar = head ? null : undefined;
    }
    // The music head must hear exactly what the church head hears, so it is paired by ear and never
    // brings a second ear of its own.
    const ear = secondEar ? (head?.meta.ear ?? null) : "yamnet";
    const musicUrl = musicHeadUrl && calibration ? musicHeadFor(musicHeadUrl, ear) : undefined;
    const loadedMusic = musicUrl ? await loadHead(musicUrl) : undefined;
    const music = loadedMusic && loadedMusic.meta.ear === ear && (loadedMusic.meta.takes?.length ?? 0) > 0 ? loadedMusic : undefined;
    const realRules = calibration ? await loadRealRules(rulesUrl) : null;
    if (calibration && realRules) {
      const applied = withRealRules(calibration, head, realRules);
      calibration = applied.calibration;
      head = applied.head;
    }
    const recogniser = createRecogniser({
      inputRate,
      infer: runner.infer,
      now: () => performance.now(),
      ...(calibration ? { calibration } : {}),
      ...(head ? { head, physicsCutoff: head.meta.physicsCutoff ?? null } : {}),
      ...(secondEar ? { secondEar } : {}),
      ...(music ? { music } : {}),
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
