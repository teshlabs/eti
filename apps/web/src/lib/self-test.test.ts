import { describe, expect, it } from "vitest";
import { drainPerHour, median, modelMemory, readBatteryMark, readMemory, writeBatteryMark, type BatteryMark } from "./self-test";

const hour = 3_600_000;

describe("median", () => {
  it("takes the middle, or the mean of the two middle values", () => {
    expect(median([30, 10, 20])).toBe(20);
    expect(median([1, 4, 2, 3])).toBe(2.5);
    expect(median([])).toBeNaN();
  });
});

describe("drainPerHour", () => {
  const mark = (at: number, level: number, charging = false): BatteryMark => ({ at, level, charging });
  it("gives percent an hour between two unplugged readings", () => {
    expect(drainPerHour(mark(0, 0.9), mark(hour / 2, 0.86))).toBeCloseTo(8, 6);
  });
  it("refuses to guess when charging, too soon or the level went up", () => {
    expect(drainPerHour(null, mark(hour, 0.5))).toBeNull();
    expect(drainPerHour(mark(0, 0.9, true), mark(hour, 0.8))).toBeNull();
    expect(drainPerHour(mark(0, 0.9), mark(hour, 0.8, true))).toBeNull();
    expect(drainPerHour(mark(0, 0.9), mark(5 * 60_000, 0.89))).toBeNull();
    expect(drainPerHour(mark(0, 0.8), mark(hour, 0.9))).toBeNull();
  });
  it("keeps the last reading between tests, and ignores a damaged one", () => {
    const store = new Map<string, string>();
    const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) };
    expect(readBatteryMark(storage)).toBeNull();
    writeBatteryMark(storage, mark(5, 0.5));
    expect(readBatteryMark(storage)).toEqual(mark(5, 0.5));
    store.set("eti.selftest.battery", "{not json");
    expect(readBatteryMark(storage)).toBeNull();
  });
});

describe("memory", () => {
  it("reads the process and free memory from the app, and the heap in a browser", async () => {
    const plugin = { memory: async () => ({ pssKb: 204800, availKb: 1048576 }) };
    expect(await readMemory(true, performance, plugin)).toEqual({ megabytes: 200, source: "process", freeMegabytes: 1024 });
    const perf = { memory: { usedJSHeapSize: 52428800 } } as unknown as Performance;
    expect(await readMemory(false, perf, plugin)).toEqual({ megabytes: 50, source: "js-heap", freeMegabytes: null });
    const failing = { memory: async (): Promise<{ pssKb: number; availKb: number }> => Promise.reject(new Error("no method")) };
    expect(await readMemory(true, {} as Performance, failing)).toBeNull();
  });
  it("counts the models by the fall in free memory when it is known, else by the rise in the app", () => {
    expect(modelMemory({ megabytes: 100, source: "process", freeMegabytes: 2000 }, { megabytes: 130, source: "process", freeMegabytes: 1880 })).toBe(120);
    expect(modelMemory({ megabytes: 40, source: "js-heap", freeMegabytes: null }, { megabytes: 55, source: "js-heap", freeMegabytes: null })).toBe(15);
    expect(modelMemory(null, { megabytes: 1, source: "js-heap", freeMegabytes: null })).toBeNull();
  });
});
