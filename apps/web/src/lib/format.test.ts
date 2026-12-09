import { describe, expect, it } from "vitest";
import { formatLevel, numberRows } from "./format";

describe("formatLevel", () => {
  it("reads like -18 dBFS", () => {
    expect(formatLevel(-18.2)).toBe("-18 dBFS");
    expect(formatLevel(-17.6)).toBe("-18 dBFS");
  });
  it("is null for silence or no value", () => {
    expect(formatLevel(null)).toBeNull();
    expect(formatLevel(Number.NEGATIVE_INFINITY)).toBeNull();
  });
});

describe("numberRows", () => {
  it("lists every value that exists", () => {
    const rows = numberRows({ contextSampleRate: 48000, trackSampleRate: 48000, channelCount: 1 });
    expect(rows.map((r) => r.value)).toEqual(["48000 Hz", "48000 Hz", "1"]);
  });
  it("leaves out what the browser did not report", () => {
    const rows = numberRows({ contextSampleRate: 48000, trackSampleRate: null, channelCount: null });
    expect(rows).toHaveLength(1);
  });
  it("is empty when nothing exists, so the card can be hidden", () => {
    expect(numberRows({ contextSampleRate: 0, trackSampleRate: null, channelCount: null })).toEqual([]);
  });
});
