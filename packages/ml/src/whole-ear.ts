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
  /** The level reader on the same network, or null for a file that has none. */
  levels: WholeEarLevels | null;
}

/**
 * The level reader that shares the ear's network (training/scripts/ear_levels.py, export_level_ear.py). Its first
 * `parts.length` outputs are each part's level against the loudest part, in dB as the seat hears them; the rest
 * are each part's share of each tone zone. A call is made only where the model's file carries a line for
 * it, and a line is written there only when its calls were right often enough on songs the reader never
 * trained on (training/scripts/level_calls.py).
 */
export interface WholeEarLevels {
  parts: readonly string[];
  zones: readonly string[];
  /** A reading at or under this is the singer buried under the band, chosen with the model. */
  voiceBuriedBelowDb: number;
  /** Per part, how far over the singer it must read to be called too loud. A part missing is never called. */
  overVoiceDb: Readonly<Record<string, number>>;
  /** Per tone zone, the share of the zone one part must read to be named as its cause. */
  culpritShare: Readonly<Record<string, number>>;
  /** Per tone zone, the parts that may be named; a zone missing may name any. */
  culpritParts?: Readonly<Record<string, readonly string[]>>;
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
  return { classes: o.classes as string[], thresholds, levels: parseLevels((o as { levels?: unknown }).levels) };
}

/** The level reader's part of the file, or null when it is missing or does not say what the reader needs. */
function parseLevels(json: unknown): WholeEarLevels | null {
  const o = json as { parts?: unknown; zones?: unknown; voiceBuriedBelowDb?: unknown } | null | undefined;
  const strings = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === "string");
  if (!o || !strings(o.parts) || !strings(o.zones) || !o.parts.includes("voice") || o.parts.length < 2) return null;
  const below = o.voiceBuriedBelowDb;
  if (typeof below !== "number" || !Number.isFinite(below) || below >= 0) return null;
  return { parts: o.parts, zones: o.zones, voiceBuriedBelowDb: below, overVoiceDb: numbers((o as { overVoiceDb?: unknown }).overVoiceDb), culpritShare: numbers((o as { culpritShare?: unknown }).culpritShare), ...lists((o as { culpritParts?: unknown }).culpritParts) };
}

/** The culprit parts, when the file names them; anything not a list of words is ignored. */
function lists(json: unknown): { culpritParts?: Record<string, string[]> } {
  if (!json || typeof json !== "object") return {};
  const out: Record<string, string[]> = {};
  for (const [k, v] of Object.entries(json)) if (Array.isArray(v)) out[k] = v.filter((x): x is string => typeof x === "string");
  return { culpritParts: out };
}

/** The entries of an object that are finite numbers; anything else in the file is ignored. */
function numbers(json: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (json && typeof json === "object") for (const [k, v] of Object.entries(json)) if (typeof v === "number" && Number.isFinite(v)) out[k] = v;
  return out;
}

/** How many numbers the level reader gives: each part's level, then each part's share of each zone. */
export function levelOutputs(levels: WholeEarLevels): number {
  return levels.parts.length * (1 + levels.zones.length);
}

/** The singer's level minus the loudest other part's, in dB, or null when the reading does not fit the file. */
export function voiceGapDb(readings: ArrayLike<number>, levels: WholeEarLevels): number | null {
  if (readings.length !== levelOutputs(levels)) return null;
  const v = levels.parts.indexOf("voice");
  let loudest = -Infinity;
  for (let i = 0; i < levels.parts.length; i++) if (i !== v) loudest = Math.max(loudest, readings[i] as number);
  const gap = (readings[v] as number) - loudest;
  return Number.isFinite(gap) ? gap : null;
}

/** A part reading quieter than this against the loudest is not playing, so nothing is said against it. */
const VOICE_PRESENT_DB = -20;

export interface PartCalls {
  /** The part furthest past its too-loud line against the singer, and how far past, in dB. */
  loud: { part: string; pastDb: number } | null;
  /** Per tone zone the file has a line for: the part with the largest share and how far that is past the line. */
  culprits: Record<string, { part: string; pastShare: number }>;
}

/**
 * The level reader's calls beyond the singer: which part is over the singer, and which part carries a tone
 * zone. `heard` says whether the ear names a part, so a part it does not name is not called too loud; a part
 * it cannot name (bass) passes `heard` by being left to the level reading alone.
 */
export function partCalls(readings: ArrayLike<number>, levels: WholeEarLevels, heard: (part: string) => boolean): PartCalls | null {
  if (readings.length !== levelOutputs(levels)) return null;
  const at = (i: number): number => readings[i] as number;
  const voice = levels.parts.indexOf("voice");
  let loud: PartCalls["loud"] = null;
  if (at(voice) > VOICE_PRESENT_DB) {
    levels.parts.forEach((part, i) => {
      const line = levels.overVoiceDb[part];
      if (i === voice || line === undefined || !heard(part)) return;
      const past = at(i) - at(voice) - line;
      if (past > 0 && (loud === null || past > loud.pastDb)) loud = { part, pastDb: past };
    });
  }
  const culprits: PartCalls["culprits"] = {};
  levels.zones.forEach((zone, z) => {
    const line = levels.culpritShare[zone];
    if (line === undefined) return;
    let best = -1;
    let share = 0;
    levels.parts.forEach((_, i) => {
      const s = Math.pow(10, at(levels.parts.length + i * levels.zones.length + z) / 10);
      if (s > share) {
        share = s;
        best = i;
      }
    });
    const part = levels.parts[best];
    const allowed = levels.culpritParts?.[zone];
    if (part !== undefined && (!allowed || allowed.includes(part))) culprits[zone] = { part, pastShare: share - line };
  });
  return { loud, culprits };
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

export interface WholeEarReading {
  scores: Float32Array;
  /** The level reader's numbers, or null when the file has no level reader. */
  levels: Float32Array | null;
}

export interface WholeEar {
  config: WholeEarConfig;
  read(audio32k: Float32Array): Promise<WholeEarReading>;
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
      // A file with a level reader that gives the wrong number of readings still names what is playing.
      const levels = out["levels"]?.data;
      const fits = config.levels !== null && levels instanceof Float32Array && levels.length === levelOutputs(config.levels);
      return { scores, levels: fits ? levels : null };
    },
    dispose: () => session.release(),
  };
}
