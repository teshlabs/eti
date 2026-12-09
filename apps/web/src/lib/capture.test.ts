import { describe, expect, it } from "vitest";
import { RAW_CONSTRAINTS, classifyFailure, describeCapture } from "./capture";

describe("RAW_CONSTRAINTS", () => {
  it("asks for every phone processing stage to be off", () => {
    expect(RAW_CONSTRAINTS.echoCancellation).toBe(false);
    expect(RAW_CONSTRAINTS.noiseSuppression).toBe(false);
    expect(RAW_CONSTRAINTS.autoGainControl).toBe(false);
  });
});

describe("describeCapture", () => {
  it("confirms processing off when all three stages are off", () => {
    const r = describeCapture(
      { echoCancellation: false, noiseSuppression: false, autoGainControl: false, sampleRate: 48000, channelCount: 1 },
      48000,
    );
    expect(r.processingOff).toBe(true);
    expect(r.trackSampleRate).toBe(48000);
    expect(r.channelCount).toBe(1);
  });

  it("says processing is on if the browser ignored one request", () => {
    const r = describeCapture({ echoCancellation: false, noiseSuppression: true, autoGainControl: false }, 44100);
    expect(r.noiseSuppression).toBe("on");
    expect(r.processingOff).toBe(false);
  });

  it("says processing is on even when another stage is unknown", () => {
    expect(describeCapture({ autoGainControl: true }, 48000).processingOff).toBe(false);
  });

  it("does not claim off when the browser does not say", () => {
    const r = describeCapture({ echoCancellation: false }, 48000);
    expect(r.processingOff).toBeNull();
    expect(r.trackSampleRate).toBeNull();
  });
});

describe("classifyFailure", () => {
  it.each([
    ["NotAllowedError", "denied"],
    ["NotFoundError", "no-mic"],
    ["NotReadableError", "busy"],
    ["TypeError", "unsupported"],
    ["Whatever", "other"],
  ])("maps %s to %s", (name, expected) => {
    const e = new Error("x");
    e.name = name;
    expect(classifyFailure(e)).toBe(expected);
  });

  it("handles a thrown non-error", () => {
    expect(classifyFailure("nope")).toBe("other");
  });
});
