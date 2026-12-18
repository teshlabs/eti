// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";
import {
  MS,
  cubicBezier,
  countAt,
  countUp,
  easeOut,
  firstLoadDelay,
  markListShown,
  resetStagger,
  sheetDrop,
  sheetRise,
  staggerDelay,
  leave,
  nextChipCount,
  pushEnter,
  pushLeave,
  rise,
  tabEnter,
  tabLeave,
  watchVisibility,
  wordIn,
  wordOut,
} from "./motion";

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

describe("tab change: a fade-through with no overlap", () => {
  const node = document.createElement("div");
  it("the old tab is fully gone before the new one starts to show", () => {
    const out = tabLeave(node, { reduced: false });
    const enter = tabEnter(node, { reduced: false });
    expect(out.delay + out.duration).toBeLessThanOrEqual(enter.delay);
    // During its delay the new tab is held at its first frame, which must be invisible.
    expect(enter.css(0, 1)).toContain("opacity: 0");
    expect(out.css(0, 1)).toBe("opacity: 0");
  });
  it("is short enough to feel instant: 300 ms end to end, about 18 frames at 60 fps", () => {
    const enter = tabEnter(node, { reduced: false });
    expect(enter.delay + enter.duration).toBeLessThanOrEqual(300);
  });
  it("the new tab only grows slightly into place and never slides", () => {
    const enter = tabEnter(node, { reduced: false });
    expect(enter.css(0, 1)).toBe("opacity: 0; transform: scale(0.9850)");
    expect(enter.css(1, 0)).toBe("opacity: 1; transform: scale(1.0000)");
    expect(enter.css(0.5, 0.5)).not.toContain("translate");
  });
  it("with reduced motion the switch is instant", () => {
    for (const make of [tabEnter, tabLeave]) {
      const t = make(node, { reduced: true });
      expect(t.duration).toBe(0);
      expect(t.delay).toBe(0);
    }
  });
});

describe("push: the new screen covers the old one, which moves less (parallax)", () => {
  const node = document.createElement("div");
  it("forward: the new screen enters from the full width, the old one goes 28 percent left and dims", () => {
    expect(pushEnter(node, { reduced: false }).css(0, 1)).toBe("opacity: 1; transform: translateX(100%)");
    expect(pushEnter(node, { reduced: false }).css(1, 0)).toBe("opacity: 1; transform: translateX(0%)");
    const old = pushLeave(node, { reduced: false });
    expect(old.css(1, 0)).toBe("opacity: 1; transform: translateX(0%)");
    expect(old.css(0, 1)).toBe("opacity: 0.55; transform: translateX(-28%)");
  });
  it("back: the top screen leaves to the right, the one beneath returns from 28 percent left", () => {
    expect(pushLeave(node, { back: true, reduced: false }).css(0, 1)).toBe("opacity: 1; transform: translateX(100%); z-index: 2");
    expect(pushEnter(node, { back: true, reduced: false }).css(0, 1)).toBe("opacity: 0.55; transform: translateX(-28%)");
  });
  it("runs on the spring, which settles quickly and never overshoots", () => {
    const t = pushEnter(node, { reduced: false });
    expect(t.duration).toBeLessThan(500);
    for (let i = 0; i <= 20; i++) expect(t.easing(i / 20)).toBeLessThanOrEqual(1.001);
  });
  it("with reduced motion it is a plain fade of at most 150 ms", () => {
    for (const make of [pushEnter, pushLeave]) {
      const t = make(node, { reduced: true });
      expect(t.duration).toBeLessThanOrEqual(150);
      expect(t.css(0.5, 0.5)).not.toContain("transform");
    }
  });
});

describe("sheets", () => {
  const node = document.createElement("div");
  it("rise from the bottom edge and drop back; reduced motion only fades", () => {
    expect(sheetRise(node, { reduced: false }).css(0, 1)).toContain("translateY(100%)");
    expect(sheetRise(node, { reduced: false }).css(1, 0)).toContain("translateY(0%)");
    expect(sheetDrop(node, { reduced: false }).css(0, 1)).toContain("translateY(100%)");
    expect(sheetRise(node, { reduced: true }).css(0.5, 0.5)).not.toContain("transform");
  });
});

describe("list stagger", () => {
  it("delays each row a little more, up to a cap", () => {
    expect(staggerDelay(0)).toBe(0);
    expect(staggerDelay(3)).toBe(120);
    expect(staggerDelay(100)).toBe(320);
  });
  it("plays only the first time a list appears, and not at all with reduced motion", () => {
    resetStagger();
    expect(firstLoadDelay("reports", 2, false)).toBe(80);
    markListShown("reports");
    expect(firstLoadDelay("reports", 2, false)).toBe(0);
    resetStagger();
    expect(firstLoadDelay("reports", 2, true)).toBe(0);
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

describe("compositor only", () => {
  it("every transition writes only opacity, transform and z-index", () => {
    const node = document.createElement("div");
    const all = [rise, leave, tabEnter, tabLeave, pushEnter, pushLeave, sheetRise, sheetDrop, wordIn, wordOut];
    for (const make of all) {
      for (const reduced of [false, true]) {
        const t = make(node, { reduced });
        for (const x of [0, 0.3, 1]) {
          const props = t.css(x, 1 - x).split(";").map((p) => p.split(":")[0]!.trim()).filter(Boolean);
          for (const p of props) expect(["opacity", "transform", "z-index"]).toContain(p);
        }
      }
    }
  });
});
