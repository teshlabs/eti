import { describe, expect, it } from "vitest";
import type { MlpHead } from "./head-mlp";
import type { LiveCalibration } from "./live-fusion";
import { parseRealRules, withRealRules } from "./real-rules";

const cal: LiveCalibration = { bench: "b", entries: { keys: { presentAt: 0.15, platt: { a: 1, b: 0 } }, drums: { presentAt: 0.1 } } };
const head = { meta: { rulesFor: ["organ"], thresholds: { keys: 0.97 } } } as unknown as MlpHead;

describe("real-music rules", () => {
  it("hands the listed entries to the rules at the measured bars, keeping everything else", () => {
    const out = withRealRules(cal, head, { source: "s", entries: { keys: 0.22 } });
    expect(out.calibration.entries["keys"]).toEqual({ presentAt: 0.22, platt: { a: 1, b: 0 } });
    expect(out.calibration.entries["drums"]).toEqual({ presentAt: 0.1 });
    expect(out.head?.meta.rulesFor).toEqual(["keys", "organ"]);
    // The inputs are left as they were, so round 3 stays exactly round 3.
    expect(cal.entries["keys"]?.presentAt).toBe(0.15);
    expect(head.meta.rulesFor).toEqual(["organ"]);
  });

  it("works without a head", () => {
    expect(withRealRules(cal, undefined, { source: "s", entries: { keys: 0.3 } }).head).toBeUndefined();
  });

  it("reads a file and drops bars that are not class scores", () => {
    expect(parseRealRules({ source: "s", entries: { keys: 0.2, bad: 1.5, worse: "x", none: 0 } })).toEqual({ source: "s", entries: { keys: 0.2 } });
    expect(parseRealRules(null)).toBeNull();
    expect(parseRealRules({ entries: {} })).toBeNull();
  });
});
