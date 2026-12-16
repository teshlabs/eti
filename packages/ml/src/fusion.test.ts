import { describe, expect, it } from "vitest";
import { DEFAULT_BARS, applyPlatt, createDepthSmoother, expectedCalibrationError, fitPlatt, fuse, matchFingerprint, reportAtDepth, supportedDepth } from "./fusion";

describe("fusion", () => {
  it("says nothing is known with no evidence", () => {
    expect(fuse({})).toEqual({ probability: 0, used: [] });
  });
  it("is more sure when independent sources agree than from the rules alone", () => {
    const alone = fuse({ rules: 0.7 }).probability;
    const together = fuse({ rules: 0.7, head: 0.8, physics: 0.8 }).probability;
    expect(together).toBeGreaterThan(alone);
  });
  it("is less sure when a source disagrees", () => {
    expect(fuse({ rules: 0.8, head: 0.1 }).probability).toBeLessThan(fuse({ rules: 0.8 }).probability);
  });
  it("lets a missing source stay silent instead of voting no", () => {
    const f = fuse({ rules: 0.9, venue: 0.95 });
    expect(f.used).toEqual(["rules", "venue"]);
    expect(f.probability).toBeGreaterThan(0.8);
  });
  it("stays between 0 and 1 for extreme inputs", () => {
    for (const p of [0, 1, 0.5]) {
      const v = fuse({ rules: p, head: p, physics: p, venue: p }).probability;
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
    }
  });
});

describe("calibration", () => {
  // A model that says 0.9 but is right only 60 percent of the time.
  const make = (n: number, said: number, rightShare: number) => {
    const p: number[] = [];
    const y: boolean[] = [];
    for (let i = 0; i < n; i++) {
      p.push(said);
      y.push(i / n < rightShare);
    }
    return { p, y };
  };
  it("measures overconfidence", () => {
    const { p, y } = make(200, 0.9, 0.6);
    expect(expectedCalibrationError(p, y)).toBeCloseTo(0.3, 1);
  });
  it("fitted scaling brings stated confidence down to how often it was right", () => {
    const hi = make(200, 0.9, 0.6);
    const lo = make(200, 0.2, 0.05);
    const p = [...hi.p, ...lo.p];
    const y = [...hi.y, ...lo.y];
    const platt = fitPlatt(p, y);
    const after = p.map((x) => applyPlatt(x, platt));
    expect(expectedCalibrationError(after, y)).toBeLessThan(expectedCalibrationError(p, y) / 2);
  });
  it("leaves an already calibrated model alone", () => {
    const platt = fitPlatt([0.5], [true], 0);
    expect(applyPlatt(0.7, platt)).toBeCloseTo(0.7, 6);
  });
});

describe("depth follows the evidence", () => {
  it("reports the family when unsure, the kit when surer, never a part the entry cannot reach", () => {
    expect(supportedDepth("kit", 0.3)).toBeNull();
    expect(supportedDepth("kit", 0.45)).toBe("family");
    expect(supportedDepth("kit", 0.7)).toBe("instrument");
    expect(supportedDepth("kit", 0.99)).toBe("instrument");
  });
  it("lets a part be reported once it is sure", () => {
    expect(supportedDepth("hi-hat", 0.9)).toBe("part");
    expect(supportedDepth("hi-hat", 0.7)).toBe("instrument");
  });
  it("cuts a detection back to the depth it earned", () => {
    const d = { id: "hi-hat", depth: "part" as const, confidence: 0.5, levelDb: null, calibrated: true };
    expect(reportAtDepth(d)?.id).toBe("drums");
    expect(reportAtDepth({ ...d, confidence: 0.2 })).toBeNull();
    expect(DEFAULT_BARS.part).toBeGreaterThan(DEFAULT_BARS.instrument);
  });
  it("only deepens after the deeper depth holds for a few frames, and shallows at once", () => {
    const s = createDepthSmoother(3);
    expect(s.update("kit", "family")).toBe("family");
    expect(s.update("kit", "instrument")).toBe("family");
    expect(s.update("kit", "instrument")).toBe("family");
    expect(s.update("kit", "instrument")).toBe("instrument");
    expect(s.update("kit", "family")).toBe("family");
    expect(s.update("kit", null)).toBeNull();
  });
});

describe("venue fingerprint", () => {
  const template = [-30, -25, -20, -18, -22, -35, -45, -55];
  it("matches the same shape at any level", () => {
    expect(matchFingerprint(template.map((x) => x + 12), template)).toBeGreaterThan(0.99);
  });
  it("matches a different shape poorly", () => {
    expect(matchFingerprint([...template].reverse(), template)).toBeLessThan(0.5);
  });
  it("matches nothing when sizes differ or the spectrum is flat", () => {
    expect(matchFingerprint([1, 2], template)).toBe(0);
    expect(matchFingerprint(new Array(8).fill(-30), template)).toBe(0);
  });
});
