import { describe, expect, it } from "vitest";
import { createPlaceholderEngine } from "./index";

describe("placeholder engine", () => {
  it("reports a full-scale square wave at 0 dBFS", () => {
    const engine = createPlaceholderEngine(48000);
    const block = new Float32Array(480).map((_, i) => (i % 2 === 0 ? 1 : -1));
    const report = engine.process(block);
    expect(report.rmsDbfs).toBeCloseTo(0, 6);
    expect(report.peak).toBe(1);
  });

  it("reports half amplitude about 6 dB down", () => {
    const engine = createPlaceholderEngine(48000);
    const report = engine.process(new Float32Array(480).fill(0.5));
    expect(report.rmsDbfs).toBeCloseTo(-6.02, 2);
  });

  it("reports silence as negative infinity", () => {
    const report = createPlaceholderEngine(48000).process(new Float32Array(480));
    expect(report.rmsDbfs).toBe(Number.NEGATIVE_INFINITY);
  });

  it("advances time by the samples consumed, even for uneven blocks", () => {
    const engine = createPlaceholderEngine(48000);
    engine.process(new Float32Array(480));
    engine.process(new Float32Array(240));
    expect(engine.process(new Float32Array(480)).timeSeconds).toBeCloseTo(0.015, 9);
  });

  it("rejects a bad sample rate", () => {
    expect(() => createPlaceholderEngine(0)).toThrow(RangeError);
  });
});
