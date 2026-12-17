import { bandPower, estimateBalance, learnTemplate, refineTemplate } from "@eti/dsp";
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
}

export interface BalanceTemplates {
  version: 1;
  /** Band power of the room with nothing playing, taken off before anything is judged. */
  noisePower: number[];
  inputs: TaughtInput[];
}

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

/** The templates from the line check: one recording per input, plus a few seconds of silence. Frames are band levels in dB. */
export function teachTemplates(silenceFrames: ReadonlyArray<readonly number[]>, taught: ReadonlyArray<{ group: BalanceGroup; frames: ReadonlyArray<readonly number[]> }>, now: number): BalanceTemplates {
  const bands = silenceFrames[0]?.length ?? taught[0]?.frames[0]?.length ?? 0;
  const noisePower = new Array<number>(bands).fill(0);
  for (const f of silenceFrames) {
    const p = bandPower(f);
    for (let k = 0; k < bands; k++) noisePower[k] = (noisePower[k] as number) + (p[k] as number) / silenceFrames.length;
  }
  const inputs: TaughtInput[] = [];
  for (const t of taught) {
    // An input that was too quiet to tell from the room's hiss teaches nothing; it is left out and balance says Not sure for it.
    try {
      inputs.push({ group: t.group, template: learnTemplate(t.frames, { noisePower }), learnedAt: now, refinedBy: 0 });
    } catch {
      continue;
    }
  }
  return { version: 1, noisePower, inputs };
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
  /** Feed a frame's band levels (dB) with the moment and what the recogniser hears. Null until there is enough to judge. */
  update(timeSeconds: number, levelsDb: readonly number[], moment: Moment | null, instruments: readonly InstrumentState[] | null): BalanceReading | null;
  /** The five-second average now, in band power: the "before" or "after" of a volunteer move. */
  recentPower(): number[] | null;
  /** One volunteer move changed `group` by `gainChangeDb` and nothing else. Returns true when a template changed. */
  learnFromMove(group: BalanceGroup, gainChangeDb: number, before: readonly number[], after: readonly number[]): boolean;
  templates(): BalanceTemplates;
  setTemplates(next: BalanceTemplates): void;
  reset(): void;
}

export function createBalanceTracker(initial: BalanceTemplates = emptyTemplates()): BalanceTracker {
  let taught = initial;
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

  return {
    update(timeSeconds, levelsDb, moment, instruments) {
      times.push(timeSeconds);
      frames.push(bandPower(levelsDb));
      while (times.length > 0 && (times[0] as number) < timeSeconds - BALANCE_WINDOW_SECONDS) {
        times.shift();
        frames.shift();
      }
      const power = average();
      if (power === null || taught.inputs.length === 0 || taught.noisePower.length !== power.length) return null;

      const silent = (group: BalanceGroup): boolean => {
        const ids = GROUP_INSTRUMENTS[group];
        if (ids.length === 0 || instruments === null) return false;
        const states = ids.map((id) => instruments.find((i) => i.id === id)).filter((i): i is InstrumentState => i !== undefined);
        // Only a group the recogniser is sure is not playing is dropped; unknown stays in, so a missing label cannot hide an input.
        return states.length > 0 && states.every((s) => s.present === false);
      };
      const reference = balanceReference(moment);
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

      const relativeDb: Partial<Record<BalanceGroup, number>> = {};
      const offDb: Partial<Record<BalanceGroup, number | null>> = {};
      let dominant: BalanceReading["dominant"] = null;
      const targets = moment === null ? {} : BALANCE_TARGETS[moment];
      for (const g of BALANCE_GROUPS) {
        const k = used.findIndex((i) => i.group === g);
        if (k < 0) {
          offDb[g] = null;
          continue;
        }
        const rel = Math.max(FLOOR_DB, estimate.relativeDb[k] as number);
        relativeDb[g] = rel;
        const range = g === reference ? undefined : targets[g];
        if (!range) {
          offDb[g] = null;
          continue;
        }
        const off = rel > range.high ? rel - range.high : rel < range.low ? rel - range.low : 0;
        offDb[g] = off;
        if (off > 0 && (dominant === null || off > dominant.overDb)) dominant = { group: g, overDb: off };
      }
      return { reference, relativeDb, offDb, dominant, confidence: estimate.confidence, trusted: estimate.confidence >= BALANCE_CONFIDENCE_MIN };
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
    },
    reset() {
      times.length = 0;
      frames.length = 0;
      warm = new Map();
    },
  };
}


