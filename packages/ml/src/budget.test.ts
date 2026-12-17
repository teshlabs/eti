import { describe, expect, it } from "vitest";
import { fitsBudget, musicHeadFor } from "./runner";

describe("fitsBudget", () => {
  it("goes by the median, so one slow run does not decide", () => {
    expect(fitsBudget([20, 22, 25, 90, 21])).toBe(true);
    expect(fitsBudget([38, 45, 41, 42, 39])).toBe(false);
  });
  it("says no when there are too few runs to tell", () => {
    expect(fitsBudget([5, 5])).toBe(false);
  });
  it("treats the budget itself as over", () => {
    expect(fitsBudget([40, 40, 40])).toBe(false);
  });
});

describe("memoryAllowsSecondEar", () => {
  it("keeps a phone under 4 GB on YAMNet alone, and trusts speed when the browser does not say", async () => {
    const { memoryAllowsSecondEar } = await import("./runner");
    expect(memoryAllowsSecondEar(2)).toBe(false);
    expect(memoryAllowsSecondEar(3)).toBe(false);
    expect(memoryAllowsSecondEar(4)).toBe(true);
    expect(memoryAllowsSecondEar(undefined)).toBe(true);
  });
});

describe("musicHeadFor", () => {
  it("picks the music head on the ear the church head runs on", () => {
    expect(musicHeadFor("/models/music-head.json", "mn10")).toBe("/models/music-head.json");
    expect(musicHeadFor("/models/music-head.json", "yamnet")).toBe("/models/music-head-yamnet.json");
    expect(musicHeadFor("/models/music-head.json", null)).toBeUndefined();
  });
});
