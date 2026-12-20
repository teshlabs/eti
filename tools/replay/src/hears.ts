import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import {
  createEfficientAtEar,
  createRecogniser,
  createYamnetRunner,
  instrumentNode,
  parseMlpHead,
  parseRealRules,
  withRealRules,
  type InstrumentFrame,
  type LiveCalibration,
  type MlpHead,
  type MlpHeadMeta,
  type OrtLike,
  type RecogFrame,
  type RecogniserOptions,
  type SecondEar,
} from "@eti/ml";

/**
 * What Etí says it hears, run on a recording the way the phone runs it: the same models, head and
 * calibration files the app loads from apps/web/public/models, fed in blocks like the audio tap.
 * Used to measure how often background noise is read as an instrument.
 */

const MODELS = new URL("../../../apps/web/public/models/", import.meta.url).pathname;

export type Ear = "mn10" | "yamnet";

export interface HearingModels {
  ear: Ear;
  infer: RecogniserOptions["infer"];
  calibration: LiveCalibration;
  head: MlpHead;
  secondEar: SecondEar | null;
  /** Round 4's music head, as the app loads it by default. Null when the file is absent or not asked for. */
  music: MlpHead | null;
}

function head(file: string): MlpHead {
  const meta = JSON.parse(readFileSync(join(MODELS, file), "utf8")) as MlpHeadMeta & { weights?: string };
  const bytes = readFileSync(join(MODELS, meta.weights ?? file.replace(/\.json$/, ".bin")));
  return parseMlpHead(meta, bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
}

/** Loads what the worker loads. `mn10` is the phone with memory and speed to spare; `yamnet` is the fallback.
 * `music` adds round 4's music head, which the app runs by default; off keeps the round 3 reading. */
export async function loadHearing(ear: Ear, options: { music?: boolean; realRules?: string } = {}): Promise<HearingModels> {
  const models = await loadPlain(ear, options);
  if (!options.realRules) return models;
  // Round 5: the entries in the rules file read from YAMNet's own classes, exactly as the worker applies it.
  const rules = parseRealRules(JSON.parse(readFileSync(options.realRules, "utf8")));
  if (!rules) throw new Error(`Not a real-rules file: ${options.realRules}`);
  const applied = withRealRules(models.calibration, models.head, rules);
  return { ...models, calibration: applied.calibration, head: applied.head as MlpHead };
}

async function loadPlain(ear: Ear, options: { music?: boolean }): Promise<HearingModels> {
  const require = createRequire(import.meta.url);
  const ort = require("onnxruntime-web/wasm") as OrtLike & { env: { wasm: { numThreads: number } } };
  ort.env.wasm.numThreads = 1;
  const runner = await createYamnetRunner(ort, new Uint8Array(readFileSync(join(MODELS, "yamnet.onnx"))));
  const calibration = JSON.parse(readFileSync(join(MODELS, "church-calibration.json"), "utf8")) as LiveCalibration;
  if (ear === "mn10") {
    const second = await createEfficientAtEar(ort, new Uint8Array(readFileSync(join(MODELS, "mn10.onnx"))));
    return { ear, infer: runner.infer, calibration, head: head("church-head.json"), secondEar: second, music: options.music ? head("music-head.json") : null };
  }
  return { ear, infer: runner.infer, calibration, head: head("church-head-yamnet.json"), secondEar: null, music: options.music ? head("music-head-yamnet.json") : null };
}

export interface HeardFrame {
  timeSeconds: number;
  frame: InstrumentFrame;
  /** The recogniser's whole result, for measures beyond the instrument frame (moments, rhythm). */
  recog: RecogFrame;
  /** Plain words for what is claimed, most confident first, with the confidence in percent. */
  claims: string[];
}

/** Runs samples at `rate` through the recogniser and returns every frame it reports. */
export async function hear(models: HearingModels, samples: Float32Array, rate: number, extra: Partial<RecogniserOptions> = {}): Promise<HeardFrame[]> {
  const out: HeardFrame[] = [];
  const recogniser = createRecogniser({
    inputRate: rate,
    infer: models.infer,
    calibration: models.calibration,
    head: models.head,
    physicsCutoff: models.head.meta.physicsCutoff ?? null,
    ...(models.secondEar ? { secondEar: models.secondEar } : {}),
    ...(models.music ? { music: models.music } : {}),
    ...extra,
    onFrame: (f: RecogFrame) =>
      out.push({
        timeSeconds: f.timeSeconds,
        frame: f.instrumentFrame,
        recog: f,
        claims: f.instrumentFrame.playing.map((d) => `${instrumentNode(d.id)?.label ?? d.id} ${Math.round(d.confidence * 100)}%`),
      }),
    onError: (e) => {
      throw e;
    },
  });
  // The audio tap delivers small blocks; the model waits for each patch, as if the phone were never behind.
  const block = 2048;
  for (let i = 0; i < samples.length; i += block) {
    recogniser.push(samples.subarray(i, Math.min(samples.length, i + block)));
    await recogniser.settle();
  }
  await recogniser.settle();
  return out;
}

/** Share of frames, after the first two seconds of warm-up, in which any instrument is claimed. */
export function claimRate(frames: readonly HeardFrame[], from = 2): number {
  const judged = frames.filter((f) => f.timeSeconds >= from);
  if (judged.length === 0) return 0;
  return judged.filter((f) => f.frame.playing.length > 0).length / judged.length;
}
