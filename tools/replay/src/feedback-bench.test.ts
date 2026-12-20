import { describe, expect, it } from "vitest";
import { roomResponse, runBench } from "./feedback-bench";

const room = { speakerToMicM: 4, speakerToPhoneM: 10, rt60Seconds: 1, seed: 7 };

describe("feedback bench", () => {
  it("builds a room that is silent until the sound has travelled, then decays by about 60 dB over its echo time", () => {
    const h = roomResponse(4, 1, 1);
    const delay = Math.round((4 / 343) * 48000);
    expect(h.slice(0, delay).every((v) => v === 0)).toBe(true);
    const energy = (from: number, to: number): number => h.slice(Math.round(from * 48000), Math.round(to * 48000)).reduce((s, v) => s + v * v, 0);
    const drop = 10 * Math.log10(energy(0.1, 0.2) / energy(0.9, 1.0));
    expect(drop).toBeGreaterThan(40);
    expect(drop).toBeLessThan(65);
  });

  it("does not ring a loop held 10 dB under its limit, and rings one pushed past it", () => {
    const safe = runBench({ room, source: "speech", seconds: 8, startMarginDb: -10, endMarginDb: -10, rampStartSeconds: 0 });
    expect(safe.truth.unitySeconds).toBeNull();
    expect(safe.audibleSeconds).toBeNull();
    const over = runBench({ room, source: "speech", seconds: 10, startMarginDb: -4, endMarginDb: 4, rampStartSeconds: 1, rampEndSeconds: 6 });
    expect(over.truth.unitySeconds).toBeCloseTo(3.5, 5);
    expect(over.audibleSeconds).not.toBeNull();
    expect(over.ringingSeconds).not.toBeNull();
  }, 60000);
});
