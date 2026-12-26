import { bandPower, createFrameBalance, estimateBalance, learnShapes, learnTemplate, refineTemplate, SHAPES_FOR_BACKGROUND, type FrameBalance } from "@eti/dsp";
import type { Moment } from "@eti/ml";
import { BALANCE_GROUPS, BALANCE_TARGETS, balanceReference, type BalanceGroup } from "./targets";
import type { InstrumentState } from "./instrument-tracker";

/**
 * Hearing the balance of a mix from one phone, in three layers: templates taught in the line check
 * ("Teach Etí your band"), a supervised factorisation of the last five seconds of spectrum against
 * those templates, and refinement of a template from each volunteer move. The numbers are in dB
 * relative to the main voice (or the choir, in a choir moment), because one phone in the seats cannot
 * know an absolute level for a single instrument, only how the parts stand against each other.
 */

export interface TaughtInput {
  group: BalanceGroup;
  /** Band power shape, summing to one, as heard through this PA in this room. */
  template: number[];
  learnedAt: number;
  /** How many volunteer moves have refined it. */
  refinedBy: number;
  /**
   * Several shapes from lightly smoothed frames (a voice's vowels, a keyboard's registers), for the
   * frame-by-frame fit. Missing on templates taught before it existed: those keep the single-shape fit.
   */
  shapes?: number[][];
  /** The same shapes on sixth-octave bands, for the fine fit. Missing on templates taught before it existed. */
  fineShapes?: number[][];
}

export interface BalanceTemplates {
  version: 1;
  /** Band power of the room with nothing playing, taken off before anything is judged. */
  noisePower: number[];
  inputs: TaughtInput[];
  /** Shapes of the room's own noise from the same lightly smoothed frames, for the frame-by-frame fit. */
  backgroundShapes?: number[][];
  /** The room's noise shapes on sixth-octave bands, for the fine fit. */
  fineBackgroundShapes?: number[][];
}

/**
 * How the balance is heard. "templates" fits one shape per input to the five-second average, as Etí
 * always has. "frames" fits several shapes per input to each tenth of a second and adds the powers up,
 * which measured closer to the truth on real recordings (tools/replay balance-eval). The old way stays
 * so the switch can go back, and it is used whenever templates lack the shapes the new way needs.
 */
export type BalanceMethod = "templates" | "frames" | "fine";
/**
 * The fine fit: the frame-by-frame fit on sixth-octave bands with the beta divergence at 0.5, which
 * gives a quiet part's own bands more say than Kullback-Leibler does. On the 60-trial real-recording
 * balance-eval of 19 Dec 2026 this setting (row fast6-beta) beat the shipped frames fit on every part.
 */
export const FINE_BALANCE_BETA = 0.5;
/** Frames a second the frame-by-frame fit is fed: the app emits one analysis frame every 0.1 s. */
export const BALANCE_FRAME_RATE = 10;

/** What the recogniser's instrument ids say about each group. A group is left out of the sum only when all its ids are known to be silent. */
const GROUP_INSTRUMENTS: Record<BalanceGroup, readonly string[]> = {
  "main-voice": ["speech", "lead-vocal"],
  backing: ["backing-vocals", "lead-vocal"],
  choir: ["choir"],
  keys: ["electric-piano", "acoustic-piano", "synth-pad", "synth-lead"],
  organ: ["organ"],
  kit: ["drums"],
  bass: ["bass"],
  guitar: ["guitars"],
  violin: ["strings"],
  horns: ["horns", "woodwind"],
  perc: ["percussion"],
  talking: [],
};

/** Under this the estimate is not used: no tile word, no fix. */
export const BALANCE_CONFIDENCE_MIN = 0.6;
/** Seconds of spectrum the estimate is built from. Balance moves slowly, and the average removes band-to-band flutter. */
export const BALANCE_WINDOW_SECONDS = 5;
const MIN_FRAMES = 30;
const ITERATIONS = 60;
/** A part that reads as nothing is reported as this far under, not as minus infinity, so a threshold can still compare. */
const FLOOR_DB = -40;

export function emptyTemplates(): BalanceTemplates {
  return { version: 1, noisePower: [], inputs: [] };
}

/**
 * The templates from the line check: one recording per input, plus a few seconds of silence. Frames are
 * band levels in dB. `fast` holds the same recordings as lightly smoothed frames, when the analyser gave
 * them; they teach the shapes the frame-by-frame fit uses.
 */
export function teachTemplates(
  silenceFrames: ReadonlyArray<readonly number[]>,
  taught: ReadonlyArray<{ group: BalanceGroup; frames: ReadonlyArray<readonly number[]> }>,
  now: number,
  fast?: { silenceFrames: ReadonlyArray<readonly number[]>; taught: ReadonlyArray<{ group: BalanceGroup; frames: ReadonlyArray<readonly number[]> }> },
  fine?: { silenceFrames: ReadonlyArray<readonly number[]>; taught: ReadonlyArray<{ group: BalanceGroup; frames: ReadonlyArray<readonly number[]> }> },
): BalanceTemplates {
  const bands = silenceFrames[0]?.length ?? taught[0]?.frames[0]?.length ?? 0;
  const noisePower = new Array<number>(bands).fill(0);
  for (const f of silenceFrames) {
    const p = bandPower(f);
    for (let k = 0; k < bands; k++) noisePower[k] = (noisePower[k] as number) + (p[k] as number) / silenceFrames.length;
  }
  const inputs: TaughtInput[] = [];
  for (const t of taught) {
    // An input that was too quiet to tell from the room's hiss teaches nothing; it is left out and balance says Not sure for it.
    let template: number[];
    try {
      template = learnTemplate(t.frames, { noisePower });
    } catch {
      continue;
    }
    const input: TaughtInput = { group: t.group, template, learnedAt: now, refinedBy: 0 };
    const shapes = shapesOf(fast?.taught.find((f) => f.group === t.group)?.frames);
    if (shapes) input.shapes = shapes;
    const fineShapes = shapesOf(fine?.taught.find((f) => f.group === t.group)?.frames);
    if (fineShapes) input.fineShapes = fineShapes;
    inputs.push(input);
  }
  const out: BalanceTemplates = { version: 1, noisePower, inputs };
  const background = shapesOf(fast?.silenceFrames, SHAPES_FOR_BACKGROUND);
  if (background) out.backgroundShapes = background;
  const fineBackground = shapesOf(fine?.silenceFrames, SHAPES_FOR_BACKGROUND);
  if (fineBackground) out.fineBackgroundShapes = fineBackground;
  return out;
}

function shapesOf(frames: ReadonlyArray<readonly number[]> | undefined, k?: number): number[][] | null {
  if (!frames || frames.length === 0) return null;
  try {
    return learnShapes(frames, k === undefined ? {} : { k });
  } catch {
    return null;
  }
}

/** True when every taught input and the room have the shapes the frame-by-frame fit needs. */
export function hasFrameShapes(t: BalanceTemplates): boolean {
  const bands = t.noisePower.length;
  const ok = (s: number[][] | undefined): boolean => Array.isArray(s) && s.length > 0 && s.every((x) => x.length === bands);
  return t.inputs.length > 0 && ok(t.backgroundShapes) && t.inputs.every((i) => ok(i.shapes));
}

/** True when every taught input and the room have sixth-octave shapes of one length, for the fine fit. */
export function hasFineShapes(t: BalanceTemplates): boolean {
  const bands = t.fineBackgroundShapes?.[0]?.length ?? 0;
  const ok = (s: number[][] | undefined): boolean => Array.isArray(s) && s.length > 0 && s.every((x) => x.length === bands && bands > 0);
  return t.inputs.length > 0 && ok(t.fineBackgroundShapes) && t.inputs.every((i) => ok(i.fineShapes));
}

export interface BalanceReading {
  /** The group everything is measured against. */
  reference: BalanceGroup;
  /** dB relative to the reference for every group heard, the reference at 0. */
  relativeDb: Partial<Record<BalanceGroup, number>>;
  /**
   * How far outside its allowed range each group sits for this moment: over the top of the range is
   * positive, under the bottom is negative, inside is 0. Null for a group with no target in this moment or none taught.
   */
  offDb: Partial<Record<BalanceGroup, number | null>>;
  /** The group sitting furthest over its range, and by how much, or null when nothing is over. */
  dominant: { group: BalanceGroup; overDb: number } | null;
  confidence: number;
  /** Confidence is high enough to act on. */
  trusted: boolean;
}

export interface BalanceTracker {
  /**
   * Feed a frame's band levels (dB) with the moment and what the recogniser hears, and the lightly
   * smoothed levels when the analyser gives them. Null until there is enough to judge.
   */
  update(
    timeSeconds: number,
    levelsDb: readonly number[],
    moment: Moment | null,
    instruments: readonly InstrumentState[] | null,
    fastLevelsDb?: readonly number[],
    fineLevelsDb?: readonly number[],
  ): BalanceReading | null;
  /** The five-second average now, in band power: the "before" or "after" of a volunteer move. */
  recentPower(): number[] | null;
  /** One volunteer move changed `group` by `gainChangeDb` and nothing else. Returns true when a template changed. */
  learnFromMove(group: BalanceGroup, gainChangeDb: number, before: readonly number[], after: readonly number[]): boolean;
  templates(): BalanceTemplates;
  setTemplates(next: BalanceTemplates): void;
  /** The method in use for the next frame. "fine" falls back to "frames", and "frames" to "templates", when the templates lack the shapes. */
  method(): BalanceMethod;
  reset(): void;
}

export function createBalanceTracker(initial: BalanceTemplates = emptyTemplates(), options: { method?: BalanceMethod } = {}): BalanceTracker {
  let taught = initial;
  const wanted = options.method ?? "templates";
  let frameFit: FrameBalance | null = null;
  // Which bands the frame fit reads: the third-octave fast frames or the sixth-octave fine ones.
  let frameKind: "frames" | "fine" = "frames";
  let frameCount = 0;
  const buildFrameFit = (): void => {
    frameCount = 0;
    const windowFrames = BALANCE_WINDOW_SECONDS * BALANCE_FRAME_RATE;
    if (wanted === "fine" && hasFineShapes(taught)) {
      frameKind = "fine";
      frameFit = createFrameBalance({
        inputs: taught.inputs.map((i) => i.fineShapes as number[][]),
        background: taught.fineBackgroundShapes as number[][],
        windowFrames,
        beta: FINE_BALANCE_BETA,
      });
    } else if ((wanted === "frames" || wanted === "fine") && hasFrameShapes(taught)) {
      frameKind = "frames";
      frameFit = createFrameBalance({ inputs: taught.inputs.map((i) => i.shapes as number[][]), background: taught.backgroundShapes as number[][], windowFrames });
    } else {
      frameFit = null;
    }
  };
  buildFrameFit();
  const times: number[] = [];
  const frames: number[][] = [];
  let warm: Map<BalanceGroup, number> = new Map();

  function average(): number[] | null {
    if (frames.length < MIN_FRAMES) return null;
    const bands = (frames[0] as number[]).length;
    const mean = new Array<number>(bands).fill(0);
    for (const f of frames) for (let k = 0; k < bands; k++) mean[k] = (mean[k] as number) + (f[k] as number) / frames.length;
    return mean;
  }

  const silentIn = (instruments: readonly InstrumentState[] | null) => (group: BalanceGroup): boolean => {
    const ids = GROUP_INSTRUMENTS[group];
    if (ids.length === 0 || instruments === null) return false;
    const states = ids.map((id) => instruments.find((i) => i.id === id)).filter((i): i is InstrumentState => i !== undefined);
    // Only a group the recogniser is sure is not playing is dropped; unknown stays in, so a missing label cannot hide an input.
    return states.length > 0 && states.every((s) => s.present === false);
  };

  function updateFrames(fit: FrameBalance, fastLevelsDb: readonly number[], moment: Moment | null, instruments: readonly InstrumentState[] | null): BalanceReading | null {
    fit.push(fastLevelsDb);
    frameCount += 1;
    if (frameCount < MIN_FRAMES) return null;
    const reference = balanceReference(moment);
    const refIndex = taught.inputs.findIndex((i) => i.group === reference);
    if (refIndex < 0) return null;
    // Every part is read against the reference, so with the voice (or choir) not playing there is nothing to read
    // against: an instrumental or keys alone would otherwise read as everything far too loud, or far too low.
    if (silentIn(instruments)(reference)) return null;
    const estimate = fit.estimate(refIndex);
    if (estimate === null) return null;
    // Every taught input is fitted, so a silent one simply gets little; the recogniser's word only hides it from the reading.
    const silent = silentIn(instruments);
    const rel = new Map<BalanceGroup, number>();
    taught.inputs.forEach((input, k) => {
      if (input.group !== reference && silent(input.group)) return;
      rel.set(input.group, estimate.relativeDb[k] as number);
    });
    // Same scale as the shapes fit was measured with: residual 0.625 or more is no confidence.
    return reading(reference, rel, moment, Math.max(0, Math.min(1, 1 - estimate.residual / 0.625)));
  }

  function reading(reference: BalanceGroup, rel: ReadonlyMap<BalanceGroup, number>, moment: Moment | null, confidence: number): BalanceReading {
    const relativeDb: Partial<Record<BalanceGroup, number>> = {};
    const offDb: Partial<Record<BalanceGroup, number | null>> = {};
    let dominant: BalanceReading["dominant"] = null;
    const targets = moment === null ? {} : BALANCE_TARGETS[moment];
    for (const g of BALANCE_GROUPS) {
      const raw = rel.get(g);
      if (raw === undefined) {
        offDb[g] = null;
        continue;
      }
      const value = Math.max(FLOOR_DB, Number.isFinite(raw) ? raw : FLOOR_DB);
      relativeDb[g] = value;
      const range = g === reference ? undefined : targets[g];
      if (!range) {
        offDb[g] = null;
        continue;
      }
      const off = value > range.high ? value - range.high : value < range.low ? value - range.low : 0;
      offDb[g] = off;
      if (off > 0 && (dominant === null || off > dominant.overDb)) dominant = { group: g, overDb: off };
    }
    return { reference, relativeDb, offDb, dominant, confidence, trusted: confidence >= BALANCE_CONFIDENCE_MIN };
  }

  return {
    update(timeSeconds, levelsDb, moment, instruments, fastLevelsDb, fineLevelsDb) {
      const frame = frameKind === "fine" ? fineLevelsDb : fastLevelsDb;
      const frameBands = frameKind === "fine" ? (taught.fineBackgroundShapes?.[0]?.length ?? -1) : taught.noisePower.length;
      if (frameFit !== null && frame !== undefined && frame.length === frameBands) {
        // The slow frames are still kept: a volunteer move is learned from their average either way.
        times.push(timeSeconds);
        frames.push(bandPower(levelsDb));
        while (times.length > 0 && (times[0] as number) < timeSeconds - BALANCE_WINDOW_SECONDS) {
          times.shift();
          frames.shift();
        }
        return updateFrames(frameFit, frame, moment, instruments);
      }
      times.push(timeSeconds);
      frames.push(bandPower(levelsDb));
      while (times.length > 0 && (times[0] as number) < timeSeconds - BALANCE_WINDOW_SECONDS) {
        times.shift();
        frames.shift();
      }
      const power = average();
      if (power === null || taught.inputs.length === 0 || taught.noisePower.length !== power.length) return null;

      const silent = silentIn(instruments);
      const reference = balanceReference(moment);
      // The same rule as the frame fit: no reading against a reference that is not playing.
      if (silent(reference)) return null;
      const used = taught.inputs.filter((i) => i.group === reference || !silent(i.group));
      const refIndex = used.findIndex((i) => i.group === reference);
      if (refIndex < 0) return null;

      const levelsOfPower = power.map((p) => (p > 0 ? 10 * Math.log10(p) : Number.NEGATIVE_INFINITY));
      const estimate = estimateBalance(levelsOfPower, used.map((i) => i.template), refIndex, {
        iterations: ITERATIONS,
        noisePower: taught.noisePower,
        warmStart: used.map((i) => warm.get(i.group) ?? 0).some((w) => w > 0) ? used.map((i) => warm.get(i.group) ?? 0) : undefined,
      });
      warm = new Map(used.map((i, k) => [i.group, estimate.weights[k] as number]));

      return reading(reference, new Map(used.map((i, k) => [i.group, estimate.relativeDb[k] as number])), moment, estimate.confidence);
    },

    recentPower: average,

    learnFromMove(group, gainChangeDb, before, after) {
      const at = taught.inputs.findIndex((i) => i.group === group);
      if (at < 0) return false;
      const current = taught.inputs[at] as TaughtInput;
      const next = refineTemplate(current.template, before, after, gainChangeDb);
      if (next.every((v, k) => v === current.template[k])) return false;
      const inputs = taught.inputs.map((i, k) => (k === at ? { ...i, template: next, refinedBy: i.refinedBy + 1 } : i));
      taught = { ...taught, inputs };
      return true;
    },

    templates: () => taught,
    setTemplates(next) {
      taught = next;
      warm = new Map();
      buildFrameFit();
    },
    method: () => (frameFit === null ? "templates" : frameKind),
    reset() {
      times.length = 0;
      frames.length = 0;
      warm = new Map();
      frameFit?.reset();
      frameCount = 0;
    },
  };
}


