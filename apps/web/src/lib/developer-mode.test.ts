import { describe, expect, it } from "vitest";
import { TAPS_REQUIRED, createTapCounter, readDeveloperMode, tapHint, writeDeveloperMode } from "./developer-mode";

function fakeStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  };
}

describe("developer mode setting", () => {
  it("is off by default", () => {
    expect(readDeveloperMode(fakeStorage())).toBe(false);
  });
  it("persists on and off", () => {
    const s = fakeStorage();
    writeDeveloperMode(s, true);
    expect(readDeveloperMode(s)).toBe(true);
    writeDeveloperMode(s, false);
    expect(readDeveloperMode(s)).toBe(false);
  });
  it("is off when storage throws", () => {
    const blocked = {
      getItem: () => {
        throw new Error("blocked");
      },
    };
    expect(readDeveloperMode(blocked)).toBe(false);
  });
});

describe("tap counter", () => {
  it("fires on the seventh quick tap", () => {
    const c = createTapCounter();
    const results = Array.from({ length: TAPS_REQUIRED }, (_, i) => c.tap(i * 300));
    expect(results).toEqual([6, 5, 4, 3, 2, 1, 0]);
  });
  it("starts again after a pause", () => {
    const c = createTapCounter();
    for (let i = 0; i < 5; i++) c.tap(i * 300);
    expect(c.tap(10_000)).toBe(6);
  });
  it("does not fire on six taps", () => {
    const c = createTapCounter();
    let last = 99;
    for (let i = 0; i < 6; i++) last = c.tap(i * 300);
    expect(last).toBe(1);
  });
  it("can be used again after firing", () => {
    const c = createTapCounter();
    for (let i = 0; i < 7; i++) c.tap(i * 100);
    expect(c.tap(1000)).toBe(6);
  });
});

describe("tapHint", () => {
  it("says nothing for the first taps, counts down near the end, and confirms", () => {
    expect(tapHint(6)).toBe("");
    expect(tapHint(4)).toBe("4 more taps");
    expect(tapHint(1)).toBe("1 more tap");
    expect(tapHint(0)).toBe("Developer mode is on.");
  });
});
