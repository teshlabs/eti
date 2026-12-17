import { describe, expect, it } from "vitest";
import { createContext, halfToFloat, mlpProbabilities, parseMlpHead, type MlpHeadMeta } from "./head-mlp";

function toHalf(v: number): number {
  // Exact for the small values used here (powers of two and zero).
  if (v === 0) return 0;
  const sign = v < 0 ? 0x8000 : 0;
  const e = Math.floor(Math.log2(Math.abs(v)));
  const frac = Math.round((Math.abs(v) / 2 ** e - 1) * 1024);
  return sign | ((e + 15) << 10) | frac;
}

const meta: MlpHeadMeta = { format: "eti-mlp-head", version: 1, ear: "test", ids: ["a", "b"], embedding: 2, hidden: 2, context: 2, platt: { a: { a: 1, b: 0 } }, thresholds: { a: 0.5, b: null } };

function file(values: number[]): ArrayBuffer {
  const buf = new ArrayBuffer(values.length * 2);
  const view = new DataView(buf);
  values.forEach((v, i) => view.setUint16(i * 2, toHalf(v), true));
  return buf;
}

describe("the round 3 head", () => {
  it("reads half floats, including small and negative ones", () => {
    expect(halfToFloat(0x3c00)).toBe(1);
    expect(halfToFloat(0xc000)).toBe(-2);
    expect(halfToFloat(0x3800)).toBe(0.5);
    expect(halfToFloat(0)).toBe(0);
  });

  it("refuses a weights file of the wrong size, so a stale file is never used", () => {
    expect(() => parseMlpHead(meta, new ArrayBuffer(10))).toThrow(/expected/);
  });

  it("computes a known answer by hand: normalise, ReLU layer, output, Platt", () => {
    // input 4: mean 0, std 1; w1 picks input 0 for hidden 0 and input 1 (negated) for hidden 1.
    const values = [0, 0, 0, 0, 1, 1, 1, 1, 1, 0, 0, 0, 0, -1, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0];
    const head = parseMlpHead(meta, file(values));
    const p = mlpProbabilities(head, [2, 1, 0, 0]);
    // hidden = [relu(2), relu(-1)] = [2, 0]; logits a = 2, b = 0; a has Platt (1, 0), b none.
    expect(p["a"]).toBeCloseTo(1 / (1 + Math.exp(-2)), 3);
    expect(p["b"]).toBeCloseTo(0.5, 3);
  });

  it("builds the context like the training script: the hop, then the mean of the previous hops", () => {
    const ctx = createContext(2, 2);
    expect([...ctx.next([1, 1])]).toEqual([1, 1, 1, 1]);
    expect([...ctx.next([3, 3])]).toEqual([3, 3, 1, 1]);
    expect([...ctx.next([5, 5])]).toEqual([5, 5, 2, 2]);
    // Only the last two count once the window is full.
    expect([...ctx.next([7, 7])]).toEqual([7, 7, 4, 4]);
  });
});
