import { emptyFrame, instrumentNode, type InstrumentDetection, type InstrumentFrame } from "./instruments";
import type { OrtLike } from "./runner";

/**
 * The retrained ear (training/scripts/hear_all.py): EfficientAT mn10 trained end to end on real songs as
 * a phone hears them, as recorded, through a church and from a phone speaker. It reads ten seconds of
 * raw 32 kHz audio and gives one score per instrument; a score at or over that instrument's threshold
 * names it. The thresholds come with the model, chosen on songs it never trained on so that at least
 * 85% of its calls are right; an instrument with no threshold did not reach that and is never named.
 *
 * The round 6 reader named a piano in about a third of the real songs heard through a church that had
 * one, because it was a small head on an ear that never learned what a church does to sound. This ear
 * learned it, so it replaces the reader's list once it loads and passes.
 */

export const WHOLE_EAR_RATE = 32000;
/** Seconds of sound one reading covers: the length of the song clips it trained on. */
export const WHOLE_EAR_SECONDS = 10;

export interface WholeEarConfig {
  classes: readonly string[];
  /** Per class, the score that names it, or null when the class did not pass its bar. */
  thresholds: Readonly<Record<string, number | null>>;
}

/** What each of the ear's classes is called in Etí's instrument list. Classes left out are never shown. */
export const WHOLE_EAR_NODES: Readonly<Record<string, string>> = {
  voice: "voices",
  piano: "acoustic-piano",
  synthesizer: "synth-pad",
  organ: "organ",
  guitar: "guitars",
  bass: "bass",
  drums: "kit",
  cymbals: "cymbals",
  saxophone: "saxophone",
  trumpet: "trumpet",
  trombone: "trombone",
  flute: "flute",
  clarinet: "clarinet",
  violin: "violin",
  cello: "cello",
  accordion: "accordion",
  talking_drum: "talking-drum",
};

/** Reads the classes file shipped beside the model, refusing anything that does not fit the model's shape. */
export function parseWholeEarConfig(json: unknown): WholeEarConfig {
  const o = json as { classes?: unknown; thresholds?: unknown };
  if (!Array.isArray(o?.classes) || !o.classes.every((c) => typeof c === "string")) throw new Error("The ear's class list is missing");
  const t = (o.thresholds ?? {}) as Record<string, unknown>;
  const thresholds: Record<string, number | null> = {};
  for (const c of o.classes as string[]) {
    const v = t[c];
    thresholds[c] = typeof v === "number" && Number.isFinite(v) && v > 0 && v < 1 ? v : null;
  }
  return { classes: o.classes as string[], thresholds };
}

/** One frame for the Hearing panel from one reading: every passing class at or over its threshold. */
export function frameFromScores(scores: ArrayLike<number>, config: WholeEarConfig, timeSeconds: number): InstrumentFrame {
  if (scores.length !== config.classes.length) return emptyFrame(timeSeconds);
  const playing: InstrumentDetection[] = [];
  config.classes.forEach((c, i) => {
    const t = config.thresholds[c];
    const id = WHOLE_EAR_NODES[c];
    const node = id ? instrumentNode(id) : undefined;
    const s = scores[i] as number;
    if (t === null || t === undefined || !node || !(s >= t)) return;
    // Confidence on the panel: how far over its own bar the score sits, so 0.5 means "just named".
    playing.push({ id: node.id, depth: node.depth, confidence: Math.min(1, 0.5 + (0.5 * (s - t)) / Math.max(1e-6, 1 - t)), levelDb: null, calibrated: true });
  });
  playing.sort((a, b) => b.confidence - a.confidence);
  return { timeSeconds, playing, unsure: [], unknown: false };
}

/**
 * Hearing-panel steadiness for readings every two seconds (packages/ml/src/steady-hearing.ts options).
 * A part shows when two of the last three readings name it, and leaves after eight seconds unnamed.
 */
export const WHOLE_EAR_STEADY = { showWindowSeconds: 5, showHits: 2, keepWindowSeconds: 8, keepHits: 0, smoothingSeconds: 6, orderSmoothingSeconds: 20 } as const;

export interface WholeEar {
  config: WholeEarConfig;
  read(audio32k: Float32Array): Promise<Float32Array>;
  dispose(): Promise<void>;
}

export async function createWholeEar(ort: OrtLike, model: Uint8Array, config: WholeEarConfig): Promise<WholeEar> {
  const session = await ort.InferenceSession.create(model, { executionProviders: ["wasm"], graphOptimizationLevel: "all" });
  return {
    config,
    async read(audio32k) {
      const out = await session.run({ audio: new ort.Tensor("float32", audio32k, [1, audio32k.length]) });
      const scores = out["scores"]?.data;
      if (!(scores instanceof Float32Array) || scores.length !== config.classes.length) throw new Error("The ear did not return one score per instrument");
      return scores;
    },
    dispose: () => session.release(),
  };
}
