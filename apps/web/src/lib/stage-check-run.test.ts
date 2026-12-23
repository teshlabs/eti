import { describe, expect, it } from "vitest";
import { readStageCheck, stagePhaseAt } from "./stage-check-run";

describe("the stage check's prompts", () => {
  it("waits, then asks for the main down three times and back up after each", () => {
    expect(stagePhaseAt(0)).toEqual({ kind: "steady", secondsLeft: 5 });
    expect(stagePhaseAt(5.2)).toEqual({ kind: "down", mute: 1, secondsLeft: 3 });
    expect(stagePhaseAt(8.1)).toEqual({ kind: "up", mute: 1, secondsLeft: 9 });
    expect(stagePhaseAt(29.5).kind).toBe("down");
    expect(stagePhaseAt(32.5)).toEqual({ kind: "up", mute: 3, secondsLeft: 6 });
    expect(stagePhaseAt(38)).toEqual({ kind: "reading" });
  });
});

describe("reading a stage check", () => {
  /** 100 ms levels: the band at -30 dBFS with the PA carrying `p`, muted after each prompt from 0.8 s to 3.6 s. */
  function levels(p: number, band = -30): number[] {
    const out: number[] = [];
    for (let i = 0; i < 380; i++) {
      const t = i / 10;
      const muted = [5, 17, 29].some((at) => t >= at + 0.8 && t < at + 3.6);
      out.push(band + 10 * Math.log10((muted ? 0 : p) + (1 - p)));
    }
    return out;
  }

  it("says the speakers carry the sound when the mutes drop the room a long way", () => {
    const r = readStageCheck(levels(0.95), -60);
    expect(r.verdict).toBe("pa");
    expect(r.paShare).toBeCloseTo(0.95, 2);
  });

  it("says the stage carries it when the mutes barely move the room", () => {
    expect(readStageCheck(levels(0.2), -60).verdict).toBe("stage");
  });

  it("reads nothing while the band is not playing", () => {
    const r = readStageCheck(levels(0.95, -58), -60);
    expect(r.playing).toBe(false);
    expect(r.verdict).toBe("unclear");
  });
});
