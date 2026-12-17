import { entryScores, readEntries, type EntryCalibration } from "./entry-rules";
import { applyPlatt, createDepthSmoother, fuse, type Platt } from "./fusion";
import { atDepth, emptyFrame, instrumentNode, pathTo, type InstrumentDetection, type InstrumentFrame } from "./instruments";
import { createContext, mlpProbabilities, type MlpHead } from "./head-mlp";

/**
 * The live recogniser's reading once Etí Church Bench has chosen what to trust. Each entry the bench
 * could measure is decided by fusing the rules (class scores, calibrated) with a small trained head
 * over YAMNet's embedding; entries it could not measure keep the rules alone. Nothing here runs
 * unless a calibration file is given, so a build without one behaves exactly as before.
 */

/** A multi-label logistic head: one row of weights per node id, over the 1024-number embedding. */
export interface HeadWeights {
  ids: string[];
  weights: number[][];
  bias: number[];
}

export interface FusionEntry {
  /** Class score from which the rules alone claim the entry. Absent when the rules never reached the precision floor. */
  presentAt?: number;
  platt?: Platt;
  /** Fused probability from which the entry is claimed. Present only for entries the bench measured. */
  fusedAt?: number;
}

export interface LiveCalibration {
  bench: string;
  entries: Record<string, FusionEntry>;
  head?: HeadWeights;
}

const sigmoid = (x: number): number => 1 / (1 + Math.exp(-x));

/** Probability per node id from one embedding. */
export function headProbabilities(head: HeadWeights, embedding: ArrayLike<number>): Record<string, number> {
  const out: Record<string, number> = {};
  for (let k = 0; k < head.ids.length; k++) {
    const w = head.weights[k] as number[];
    let z = head.bias[k] as number;
    const n = Math.min(w.length, embedding.length);
    for (let i = 0; i < n; i++) z += (w[i] as number) * (embedding[i] as number);
    out[head.ids[k] as string] = sigmoid(z);
  }
  return out;
}

/** The rules-only part of a calibration, in the shape readEntries takes. */
export function rulesCalibration(cal: LiveCalibration): EntryCalibration {
  const entries: EntryCalibration["entries"] = {};
  for (const [id, e] of Object.entries(cal.entries)) if (e.presentAt !== undefined && e.platt) entries[id] = { presentAt: e.presentAt, platt: e.platt };
  return { bench: cal.bench, entries };
}

/**
 * One frame through the contract with fusion. `head` is the head's probability per node id for this
 * frame (from headProbabilities); without it every entry falls back to the rules.
 */
export function readFused(scores: Float32Array, head: Record<string, number> | null, timeSeconds: number, cal: LiveCalibration): InstrumentFrame {
  const base = readEntries(scores, timeSeconds, rulesCalibration(cal));
  if (!head) return base;
  const evidence = entryScores(scores);
  const governed = Object.entries(cal.entries).filter(([id, e]) => e.fusedAt !== undefined && head[id] !== undefined && instrumentNode(id));
  if (governed.length === 0) return base;
  const governedIds = new Set(governed.map(([id]) => id));

  const claimed: InstrumentDetection[] = base.playing.filter((d) => !governedIds.has(d.id));
  for (const [id, e] of governed) {
    const raw = evidence[id];
    const rules = raw === undefined ? undefined : e.platt ? applyPlatt(raw, e.platt) : raw;
    const p = fuse({ ...(rules === undefined ? {} : { rules }), head: head[id] as number }).probability;
    if (p < (e.fusedAt as number)) continue;
    const node = instrumentNode(id);
    if (node) claimed.push({ id, depth: node.depth, confidence: Math.min(1, p), levelDb: null, calibrated: true });
  }

  // The deepest claim in a chain stands for the chain: "Hi-hat" replaces "Drum kit" and "Drums", which are true but less said.
  const playing = claimed.filter((d) => !claimed.some((o) => o.id !== d.id && pathTo(o.id).some((n) => n.id === d.id)));
  playing.sort((a, b) => b.confidence - a.confidence);
  const unsure = base.unsure.filter((f) => !playing.some((d) => instrumentNode(d.id)?.family === f));
  return { ...emptyFrame(timeSeconds, false), playing, unsure };
}

/**
 * Round 3: the trained head decides every entry it was calibrated for, on its own calibrated
 * probability against the threshold chosen on the bench's validation split. Entries the head was not
 * trained for (or could not reach the precision target) keep the rules reading from `cal`, exactly as
 * before, so nothing the older reading could say is lost.
 */
export function readHeaded(scores: Float32Array, probs: Record<string, number>, timeSeconds: number, cal: LiveCalibration, head: MlpHead): InstrumentFrame {
  const base = readEntries(scores, timeSeconds, rulesCalibration(cal));
  const rules = new Set(head.meta.rulesFor ?? []);
  // An entry whose threshold is null can never be claimed by the head, so the rules keep it rather than fall silent.
  const decided = new Set(head.meta.ids.filter((id) => instrumentNode(id) && !rules.has(id) && head.meta.thresholds[id] !== null && head.meta.thresholds[id] !== undefined));
  const claimed: InstrumentDetection[] = base.playing.filter((d) => !decided.has(d.id));
  const passes = (id: string): boolean => {
    const threshold = head.meta.thresholds[id];
    const p = probs[id];
    return threshold !== null && threshold !== undefined && p !== undefined && p >= threshold;
  };
  // With consistency on, a deeper claim stands only on a parent the head also claims; a parent the
  // head never claims (no threshold) or does not decide does not block it.
  const supported = (id: string): boolean => {
    const parent = instrumentNode(id)?.parent ?? null;
    if (!head.meta.consistent || parent === null || !decided.has(parent)) return true;
    const t = head.meta.thresholds[parent];
    if (t === null || t === undefined) return true;
    return passes(parent) && supported(parent);
  };
  for (const id of decided) {
    if (!passes(id) || !supported(id)) continue;
    const node = instrumentNode(id);
    if (node) claimed.push({ id, depth: node.depth, confidence: Math.min(1, probs[id] as number), levelDb: null, calibrated: true });
  }
  const playing = claimed.filter((d) => !claimed.some((o) => o.id !== d.id && pathTo(o.id).some((n) => n.id === d.id)));
  playing.sort((a, b) => b.confidence - a.confidence);
  const unsure = base.unsure.filter((f) => !playing.some((d) => instrumentNode(d.id)?.family === f));
  return { ...emptyFrame(timeSeconds, false), playing, unsure };
}

/**
 * The reader the live recogniser keeps for one listening session. It is readFused plus the depth
 * smoother: a deeper name ("Hi-hat" over "Drums") is shown only after the evidence has held for a few
 * frames, so a chip never flickers between depths, while a shallower one is taken at once, so Etí
 * never says more than it knows.
 */
export function createFusedReader(cal: LiveCalibration, holdFrames = 3, mlp: MlpHead | null = null) {
  const smoother = createDepthSmoother(holdFrames);
  const context = mlp ? createContext(mlp.meta.embedding, mlp.meta.context) : null;
  let shownIds = new Set<string>();
  return {
    read(scores: Float32Array, embedding: ArrayLike<number> | null, timeSeconds: number): InstrumentFrame {
      let raw: InstrumentFrame;
      if (mlp && context && embedding) raw = readHeaded(scores, mlpProbabilities(mlp, context.next(embedding)), timeSeconds, cal, mlp);
      else {
        const head = embedding && cal.head ? headProbabilities(cal.head, embedding) : null;
        raw = readFused(scores, head, timeSeconds, cal);
      }
      const seen = new Set<string>();
      const playing: InstrumentDetection[] = [];
      for (const d of raw.playing) {
        seen.add(d.id);
        const shown = smoother.update(d.id, d.depth);
        playing.push(shown === null ? d : atDepth(d, shown));
      }
      // An id that has gone quiet starts again from the family next time.
      for (const id of shownIds) if (!seen.has(id)) smoother.update(id, null);
      shownIds = seen;
      return { ...raw, playing };
    },
    reset(): void {
      context?.reset();
      for (const id of shownIds) smoother.update(id, null);
      shownIds = new Set();
    },
  };
}
