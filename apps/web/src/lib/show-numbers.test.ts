import { describe, expect, it } from "vitest";
import { readShowNumbers, writeShowNumbers } from "./show-numbers";
import { rtaView } from "./answer";

function memory(): Storage {
  const data = new Map<string, string>();
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v), removeItem: (k) => void data.delete(k), clear: () => data.clear(), key: () => null, length: 0 } as Storage;
}

describe("Show numbers", () => {
  it("is off until switched on, then stays on for this phone, and off again when switched off", () => {
    const s = memory();
    expect(readShowNumbers(s)).toBe(false);
    writeShowNumbers(s, true);
    expect(readShowNumbers(s)).toBe(true);
    writeShowNumbers(s, false);
    expect(readShowNumbers(s)).toBe(false);
  });

  it("treats blocked storage as off", () => {
    const blocked = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); }, removeItem: () => { throw new Error("blocked"); } };
    expect(readShowNumbers(blocked)).toBe(false);
    expect(() => writeShowNumbers(blocked, true)).not.toThrow();
  });
});

describe("the curve against the target", () => {
  const centres = [63, 125, 250, 500, 800, 1250, 2000, 4000, 8000];

  it("a room exactly on target reads on the target line everywhere", () => {
    // Levels that follow the target shape: boom +3, warmth +2, body 0, clarity -2, air -8.
    const level = (hz: number): number => (hz < 160 ? 3 : hz < 400 ? 2 : hz < 1000 ? 0 : hz < 5000 ? -2 : -8) - 40;
    const points = rtaView(centres, centres.map(level))!;
    for (const p of points) expect(p.levelDb).toBeCloseTo(p.targetDb, 6);
  });

  it("a bass-heavy room sits above the target at the bottom only", () => {
    const level = (hz: number): number => (hz < 160 ? 9 : hz < 400 ? 2 : hz < 1000 ? 0 : hz < 5000 ? -2 : -8) - 40;
    const points = rtaView(centres, centres.map(level))!;
    expect(points[0]!.levelDb - points[0]!.targetDb).toBeCloseTo(6, 6);
    expect(points[5]!.levelDb - points[5]!.targetDb).toBeCloseTo(0, 6);
  });

  it("has nothing to say without the middle of the spectrum", () => {
    expect(rtaView([63, 125], [-30, -30])).toBeNull();
  });
});
