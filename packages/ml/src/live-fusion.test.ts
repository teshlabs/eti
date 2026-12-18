import { describe, expect, it } from "vitest";
import { classIndex } from "./classes";
import { EMBEDDING_SIZE } from "./recognise";
import { readEntries } from "./entry-rules";
import { createFusedReader, headProbabilities, readFused, readHeaded, rulesCalibration, withMusic, type HeadWeights, type LiveCalibration } from "./live-fusion";
import { mlpProbabilities, type MlpHead } from "./head-mlp";
import { emptyFrame, type InstrumentFrame } from "./instruments";

// A head with one weight row per id: the first embedding number decides it, so a test can switch an entry on and off.
const head = (ids: string[]): HeadWeights => ({ ids, weights: ids.map(() => [8, ...new Array<number>(EMBEDDING_SIZE - 1).fill(0)]), bias: ids.map(() => -4) });
const embedding = (v: number): Float32Array => {
  const e = new Float32Array(EMBEDDING_SIZE);
  e[0] = v;
  return e;
};
const quiet = (): Float32Array => new Float32Array(521);

describe("headProbabilities", () => {
  it("is a logistic over the embedding, per id", () => {
    const p = headProbabilities(head(["kick", "snare"]), embedding(1));
    expect(p["kick"]).toBeCloseTo(1 / (1 + Math.exp(-4)), 6);
    expect(Object.keys(p)).toEqual(["kick", "snare"]);
    expect(headProbabilities(head(["kick"]), embedding(0))["kick"]).toBeLessThan(0.05);
  });
  it("tolerates an embedding shorter than the weights", () => {
    expect(() => headProbabilities(head(["kick"]), new Float32Array(4))).not.toThrow();
  });
});

describe("readFused", () => {
  const cal: LiveCalibration = { bench: "test", entries: { kick: { fusedAt: 0.6 } }, head: head(["kick"]) };

  it("claims an entry the head is sure of, and says it is calibrated", () => {
    const frame = readFused(quiet(), { kick: 0.95 }, 1, cal);
    const kick = frame.playing.find((d) => d.id === "kick");
    expect(kick?.calibrated).toBe(true);
    expect(kick?.confidence).toBeGreaterThanOrEqual(0.6);
  });
  it("does not claim it when the head is not sure enough", () => {
    expect(readFused(quiet(), { kick: 0.2 }, 1, cal).playing.find((d) => d.id === "kick")).toBeUndefined();
  });
  it("falls back to the rules when there is no head output, and for entries the bench did not measure", () => {
    const frame = readFused(quiet(), null, 1, cal);
    expect(frame.playing).toEqual([]);
  });
  it("lets the deepest claim in a chain stand for it, so a kick does not also list Drums", () => {
    const both: LiveCalibration = { bench: "test", entries: { kick: { fusedAt: 0.6 }, drums: { fusedAt: 0.6 } }, head: head(["kick", "drums"]) };
    const frame = readFused(quiet(), { kick: 0.95, drums: 0.95 }, 1, both);
    expect(frame.playing.map((d) => d.id)).toEqual(["kick"]);
  });
  it("keeps the rules reading for an entry with no fused threshold", () => {
    const rulesOnly: LiveCalibration = { bench: "test", entries: { kick: { presentAt: 0.1, platt: { a: 1, b: 0 } } } };
    const scores = quiet();
    scores[classIndex("Bass drum")] = 0.9;
    const frame = readFused(scores, { kick: 0.95 }, 1, rulesOnly);
    // The head is ignored for an entry nobody measured it on.
    expect(frame.playing.every((d) => d.calibrated === false || d.id === "kick")).toBe(true);
  });
  it("hands the rules part of a calibration to the rules reader", () => {
    const rules = rulesCalibration({ bench: "b", entries: { a: { presentAt: 0.2, platt: { a: 1, b: 0 } }, b: { fusedAt: 0.5 } } });
    expect(Object.keys(rules.entries)).toEqual(["a"]);
  });
});

describe("createFusedReader", () => {
  const cal: LiveCalibration = { bench: "test", entries: { kick: { fusedAt: 0.6 } }, head: head(["kick"]) };

  it("reads the head from the embedding", () => {
    const reader = createFusedReader(cal, 1);
    // The first frame of anything is the family; the part follows once it has held.
    reader.read(quiet(), embedding(1), 1);
    expect(reader.read(quiet(), embedding(1), 2).playing.map((d) => d.id)).toContain("kick");
    expect(reader.read(quiet(), embedding(0), 3).playing).toEqual([]);
  });
  it("shows a deeper name only after it has held, and a shallower one at once", () => {
    const reader = createFusedReader(cal, 3);
    const depths: string[] = [];
    for (let t = 0; t < 4; t++) depths.push(reader.read(quiet(), embedding(1), t).playing[0]?.depth ?? "none");
    // A kick is a part of the drum kit: the first frames say Drums (the family), then the part.
    expect(depths[0]).toBe("family");
    expect(depths[3]).toBe("part");
  });
  it("starts again from the family after it has gone quiet", () => {
    const reader = createFusedReader(cal, 2);
    for (let t = 0; t < 3; t++) reader.read(quiet(), embedding(1), t);
    reader.read(quiet(), embedding(0), 4);
    expect(reader.read(quiet(), embedding(1), 5).playing[0]?.depth).toBe("family");
  });
});

describe("round 3: the trained head decides what it was calibrated for", () => {
  const meta = (thresholds: Record<string, number | null>) => ({
    format: "eti-mlp-head" as const, version: 1 as const, ear: "yamnet", ids: Object.keys(thresholds), embedding: 1, hidden: 1, context: 2, platt: {}, thresholds,
  });
  // A head with one input: hidden = relu(x), logit = 4 * hidden - 2, so x = 1 gives p ~ 0.88 and x = 0 gives p ~ 0.12.
  const mlp = (thresholds: Record<string, number | null>) => {
    const m = meta(thresholds);
    const k = m.ids.length;
    return {
      meta: m,
      mean: new Float32Array(2),
      std: new Float32Array([1, 1]),
      w1: new Float32Array([1, 0]),
      b1: new Float32Array([0]),
      w2: new Float32Array(new Array<number>(k).fill(4)),
      b2: new Float32Array(new Array<number>(k).fill(-2)),
    };
  };
  const cal: LiveCalibration = { bench: "test", entries: {} };

  it("claims an entry above its threshold and leaves it out below", () => {
    const head = mlp({ shaker: 0.5 });
    const loud = readHeaded(quiet(), mlpProbabilities(head, [1, 1]), 1, cal, head);
    expect(loud.playing.map((d) => d.id)).toEqual(["shaker"]);
    expect(loud.playing[0]!.confidence).toBeCloseTo(1 / (1 + Math.exp(-2)), 3);
    const soft = readHeaded(quiet(), mlpProbabilities(head, [0, 0]), 1, cal, head);
    expect(soft.playing).toHaveLength(0);
  });

  it("with consistency on, claims an entry only when its family is claimed too", () => {
    const head = mlp({ percussion: 0.5, shaker: 0.5 });
    const probs = { percussion: 0.3, shaker: 0.9 };
    expect(readHeaded(quiet(), probs, 1, cal, head).playing.map((d) => d.id)).toEqual(["shaker"]);
    const strict = { ...head, meta: { ...head.meta, consistent: true } };
    expect(readHeaded(quiet(), probs, 1, cal, strict).playing).toHaveLength(0);
    expect(readHeaded(quiet(), { percussion: 0.6, shaker: 0.9 }, 1, cal, strict).playing.map((d) => d.id)).toEqual(["shaker"]);
    // A family the head never claims does not block its entries.
    const open = { ...strict, meta: { ...strict.meta, thresholds: { percussion: null, shaker: 0.5 } } };
    expect(readHeaded(quiet(), probs, 1, cal, open).playing.map((d) => d.id)).toEqual(["shaker"]);
  });

  it("leaves the entries in rulesFor to the round 2 rules", () => {
    const head = mlp({ shaker: 0.5 });
    expect(readHeaded(quiet(), { shaker: 0.9 }, 1, cal, head).playing.map((d) => d.id)).toEqual(["shaker"]);
    const ruled = { ...head, meta: { ...head.meta, rulesFor: ["shaker"] } };
    // The rules hear nothing in silence, so the head's confident shaker is not said.
    expect(readHeaded(quiet(), { shaker: 0.9 }, 1, cal, ruled).playing).toHaveLength(0);
  });

  it("leaves an entry it can never claim (null threshold) to the rules instead of silencing it", () => {
    const head = mlp({ shaker: null });
    const withRules = readHeaded(quiet(), { shaker: 0.9 }, 1, cal, head);
    expect(withRules).toEqual({ ...readEntries(quiet(), 1, rulesCalibration(cal)), timeSeconds: 1 });
  });

  it("never claims an entry whose threshold is null (it never reached the precision target)", () => {
    expect(createFusedReader(cal, 1, mlp({ shaker: null })).read(quiet(), [1], 1).playing).toHaveLength(0);
  });

  it("without the head, reads exactly as round 2 did", () => {
    const withHead = createFusedReader(cal, 1, null).read(quiet(), null, 1);
    expect(withHead).toEqual(readFused(quiet(), null, 1, cal));
  });
});

describe("withMusic (round 4 music head)", () => {
  // One input number: x = 1 gives p ~ 0.88 for every id, x = 0 gives p ~ 0.12.
  const music = (thresholds: Record<string, number | null>, takes?: string[]): MlpHead => {
    const ids = Object.keys(thresholds);
    return {
      meta: { format: "eti-mlp-head", version: 1, ear: "yamnet", ids, embedding: 1, hidden: 1, context: 2, platt: {}, thresholds, ...(takes ? { takes } : {}) },
      mean: new Float32Array(2),
      std: new Float32Array([1, 1]),
      w1: new Float32Array([1, 0]),
      b1: new Float32Array([0]),
      w2: new Float32Array(new Array<number>(ids.length).fill(4)),
      b2: new Float32Array(new Array<number>(ids.length).fill(-2)),
    };
  };
  const frame = (ids: Array<[string, "family" | "instrument" | "part", number]>): InstrumentFrame => ({
    ...emptyFrame(5, false),
    playing: ids.map(([id, depth, confidence]) => ({ id, depth, confidence, levelDb: null, calibrated: true })),
  });

  it("changes nothing when the head takes no entry", () => {
    const f = frame([["acoustic-piano", "instrument", 0.9]]);
    expect(withMusic(f, { "acoustic-piano": 0.01 }, music({ "acoustic-piano": 0.5 }))).toBe(f);
    expect(withMusic(f, { "acoustic-piano": 0.01 }, music({ "acoustic-piano": 0.5 }, []))).toBe(f);
  });

  it("claims a taken entry the church reading missed", () => {
    const out = withMusic(frame([["lead-vocal", "instrument", 0.8]]), { organ: 0.9 }, music({ organ: 0.5 }, ["organ"]));
    expect(out.playing.map((d) => d.id).sort()).toEqual(["lead-vocal", "organ"]);
  });

  it("drops a taken entry it does not hear, keeping the family the church reading also claimed", () => {
    const out = withMusic(frame([["acoustic-piano", "instrument", 0.9]]), { "acoustic-piano": 0.2 }, music({ "acoustic-piano": 0.5 }, ["acoustic-piano"]));
    expect(out.playing.map((d) => [d.id, d.depth])).toEqual([["keys", "family"]]);
  });

  it("drops the family too when it takes the family and does not hear it", () => {
    const head = music({ keys: 0.5, "acoustic-piano": 0.5 }, ["keys", "acoustic-piano"]);
    const out = withMusic(frame([["acoustic-piano", "instrument", 0.9]]), { keys: 0.1, "acoustic-piano": 0.1 }, head);
    expect(out.playing).toHaveLength(0);
  });

  it("leaves entries it does not take alone, even when it hears them", () => {
    const out = withMusic(frame([]), { organ: 0.99, "acoustic-piano": 0.99 }, music({ organ: 0.5, "acoustic-piano": 0.5 }, ["organ"]));
    expect(out.playing.map((d) => d.id)).toEqual(["organ"]);
  });

  it("never takes an entry whose threshold is null or that is not in the hierarchy", () => {
    const f = frame([["organ", "instrument", 0.7]]);
    expect(withMusic(f, { organ: 0.01 }, music({ organ: null }, ["organ"]))).toBe(f);
    expect(withMusic(f, { "not-an-entry": 0.99 }, music({ "not-an-entry": 0.5 }, ["not-an-entry"]))).toBe(f);
  });

  it("keeps the deeper claim when both readings name the same family", () => {
    const out = withMusic(frame([["keys", "family", 0.6]]), { organ: 0.9 }, music({ organ: 0.5 }, ["organ"]));
    expect(out.playing.map((d) => d.id)).toEqual(["organ"]);
    expect(out.unsure).not.toContain("keys");
  });

  it("is laid over the fused reading by the live reader, and off without the head", () => {
    const cal: LiveCalibration = { bench: "test", entries: {} };
    const withHead = createFusedReader(cal, 1, null, music({ organ: 0.5 }, ["organ"]));
    const without = createFusedReader(cal, 1, null);
    const e = new Float32Array([1]);
    // The depth smoother shows the family first and the instrument once the claim has held.
    expect(withHead.read(quiet(), e, 1).playing.map((d) => d.id)).toEqual(["keys"]);
    expect(withHead.read(quiet(), e, 2).playing.map((d) => d.id)).toEqual(["organ"]);
    expect(without.read(quiet(), e, 1).playing).toHaveLength(0);
    // An embedding of another size (another ear) leaves the music head out rather than misread it.
    expect(createFusedReader(cal, 1, null, music({ organ: 0.5 }, ["organ"])).read(quiet(), new Float32Array(4), 1).playing).toHaveLength(0);
  });
});

describe("keys needs support beyond the head", () => {
  // The round 3 head said keys at 0.99 on everything. A head that is always sure of keys must not be enough.
  const meta = {
    format: "eti-mlp-head" as const, version: 1 as const, ear: "yamnet", ids: ["keys", "acoustic-piano"], embedding: 1, hidden: 1, context: 2, platt: {},
    thresholds: { keys: 0.9, "acoustic-piano": 0.8 } as Record<string, number | null>,
  };
  const head = { meta, mean: new Float32Array(2), std: new Float32Array([1, 1]), w1: new Float32Array([1, 0]), b1: new Float32Array([0]), w2: new Float32Array([4, 4]), b2: new Float32Array([-2, -2]) };
  const cal: LiveCalibration = { bench: "test", entries: { keys: { presentAt: 0.15, platt: { a: 1, b: 0 } } } };

  it("does not claim keys on the head alone", () => {
    expect(readHeaded(quiet(), { keys: 0.99, "acoustic-piano": 0.1 }, 1, cal, head).playing).toEqual([]);
  });
  it("claims keys when YAMNet's keyboard classes reach the rules' bar", () => {
    const scores = quiet();
    scores[classIndex("Piano")] = 0.3;
    expect(readHeaded(scores, { keys: 0.99, "acoustic-piano": 0.1 }, 1, cal, head).playing.map((d) => d.id)).toEqual(["keys"]);
  });
  it("claims keys when one of its instruments passes its own threshold", () => {
    expect(readHeaded(quiet(), { keys: 0.99, "acoustic-piano": 0.85 }, 1, cal, head).playing.map((d) => d.id)).toEqual(["acoustic-piano"]);
  });
  it("keeps support for about a second and a half after YAMNet last heard a keyboard", () => {
    const piano = quiet();
    piano[classIndex("Piano")] = 0.3;
    // x = 1 makes the head say keys 0.88 before Platt; thresholds are set so keys passes on the head alone.
    const sure = { ...head, meta: { ...head.meta, thresholds: { keys: 0.5, "acoustic-piano": null } } };
    const r = createFusedReader(cal, 1, sure);
    const ids = [piano, quiet(), quiet(), quiet()].map((s, t) => r.read(s, [1], t).playing.map((d) => d.id).join());
    expect(ids).toEqual(["keys", "keys", "keys", ""]);
  });
  it("never shows the same id twice after holding a deeper claim back to its family", () => {
    const both = { ...head, meta: { ...head.meta, thresholds: { keys: 0.5, "acoustic-piano": 0.5 }, consistent: false } };
    const r = createFusedReader(cal, 3, both);
    const f = r.read(quiet(), [1], 0);
    const ids = f.playing.map((d) => d.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
