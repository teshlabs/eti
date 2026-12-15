// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";
import { MS, cubicBezier, countAt, countUp, easeOut, leave, nextChipCount, rise, watchVisibility, wordIn, wordOut } from "./motion";

describe("cubicBezier", () => {
  it("starts at 0, ends at 1 and never goes backwards", () => {
    expect(easeOut(0)).toBe(0);
    expect(easeOut(1)).toBe(1);
    let last = 0;
    for (let i = 1; i <= 100; i++) {
      const v = easeOut(i / 100);
      expect(v).toBeGreaterThanOrEqual(last);
      last = v;
    }
  });
  it("is the identity for the linear curve", () => {
    const linear = cubicBezier(0, 0, 1, 1);
    for (const t of [0.1, 0.3, 0.5, 0.9]) expect(linear(t)).toBeCloseTo(t, 4);
  });
  it("leaves quickly: cubic-bezier(.2,.8,.2,1) is well past half way at 30 percent of the time", () => {
    expect(easeOut(0.3)).toBeGreaterThan(0.6);
  });
});

describe("card motion", () => {
  const node = document.createElement("div");
  it("a card rises over .4 s from 10 px down and .98 size", () => {
    const t = rise(node, { reduced: false });
    expect(t.duration).toBe(400);
    expect(t.css(0, 1)).toBe("opacity: 0; transform: translateY(10px) scale(0.98)");
    expect(t.css(1, 0)).toBe("opacity: 1; transform: translateY(0px) scale(1)");
  });
  it("a card leaves over .18 s, fading to 0 and shrinking to .98", () => {
    const t = leave(node, { reduced: false });
    expect(t.duration).toBe(180);
    expect(t.css(0, 1)).toBe("opacity: 0; transform: scale(0.98)");
  });
  it("a word fades out in .12 s and rises in over .24 s", () => {
    expect(wordOut(node, { reduced: false }).duration).toBe(120);
    expect(wordIn(node, { reduced: false }).duration).toBe(240);
  });
  it("with reduced motion everything is a fade of 150 ms or less, with no movement", () => {
    for (const make of [rise, leave, wordIn, wordOut]) {
      const t = make(node, { reduced: true });
      expect(t.duration).toBeLessThanOrEqual(150);
      expect(t.css(0.5, 0.5)).not.toContain("transform");
    }
  });
});

describe("count up", () => {
  it("is at the start, the end, and in between", () => {
    expect(countAt(2, 10, 0, 200)).toBe(2);
    expect(countAt(2, 10, 200, 200)).toBe(10);
    expect(countAt(2, 10, 500, 200)).toBe(10);
    const mid = countAt(2, 10, 100, 200);
    expect(mid).toBeGreaterThan(2);
    expect(mid).toBeLessThan(10);
  });
  it("jumps straight to the value with reduced motion", () => {
    const seen: number[] = [];
    countUp(3, 9, (v) => seen.push(v), MS.chipPop, true);
    expect(seen).toEqual([9]);
  });
  it("lands exactly on the value", () => {
    vi.useFakeTimers();
    let now = 0;
    vi.stubGlobal("performance", { now: () => now });
    vi.stubGlobal("requestAnimationFrame", (cb: (t: number) => void) => setTimeout(() => cb(now), 16) as unknown as number);
    vi.stubGlobal("cancelAnimationFrame", (id: number) => clearTimeout(id));
    const seen: number[] = [];
    countUp(0, 5, (v) => seen.push(v), 200, false);
    for (let i = 0; i < 20; i++) {
      now += 16;
      vi.advanceTimersByTime(16);
    }
    expect(seen.at(-1)).toBe(5);
    expect(seen).toEqual([...seen].sort((a, b) => a - b));
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });
});

describe("chip count", () => {
  it("adds one per tap and goes back to 0 past 8", () => {
    expect(nextChipCount(0)).toBe(1);
    expect(nextChipCount(7)).toBe(8);
    expect(nextChipCount(8)).toBe(0);
  });
});

describe("pausing while hidden", () => {
  it("marks the document hidden and clears it again", () => {
    let hidden = false;
    const doc = { get hidden() { return hidden; }, documentElement: document.documentElement, addEventListener: (_: string, cb: () => void) => (listener = cb), removeEventListener: () => undefined } as unknown as Document;
    let listener: () => void = () => undefined;
    watchVisibility(doc);
    expect(document.documentElement.dataset["hidden"]).toBeUndefined();
    hidden = true;
    listener();
    expect(document.documentElement.dataset["hidden"]).toBe("");
    hidden = false;
    listener();
    expect(document.documentElement.dataset["hidden"]).toBeUndefined();
  });
});
