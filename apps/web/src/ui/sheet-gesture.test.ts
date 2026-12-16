import { describe, expect, it } from "vitest";
import { createVelocityTracker, dragOffset, shouldDismiss } from "./sheet-gesture";

describe("sheet drag", () => {
  it("follows the finger down and resists upward", () => {
    expect(dragOffset(120)).toBe(120);
    expect(dragOffset(0)).toBe(0);
    expect(dragOffset(-4)).toBe(-4);
    expect(dragOffset(-10000)).toBe(-24);
  });
  it("closes on a fling down or a drag past a third, and springs back otherwise", () => {
    expect(shouldDismiss({ offset: 20, velocity: 900, height: 400 })).toBe(true);
    expect(shouldDismiss({ offset: 150, velocity: 0, height: 400 })).toBe(true);
    expect(shouldDismiss({ offset: 100, velocity: 0, height: 400 })).toBe(false);
    expect(shouldDismiss({ offset: 300, velocity: -400, height: 400 })).toBe(false);
  });
  it("measures release speed from the last 100 ms only", () => {
    const v = createVelocityTracker();
    v.add(0, 0);
    v.add(100, 50);
    v.add(300, 200);
    v.add(320, 250);
    expect(v.velocity()).toBeCloseTo(((320 - 300) / 50) * 1000 * (50 / 50), 0);
    v.reset();
    expect(v.velocity()).toBe(0);
  });
});
