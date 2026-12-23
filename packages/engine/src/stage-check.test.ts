import { describe, expect, it } from "vitest";
import { judgeStageCheck, muteFall } from "./stage-check";

const DT = 0.1;

/** A room level every 0.1 s: a steady song, with the PA (share p) muted from `down` to `up` seconds. */
function room(p: number, down: number, up: number, seconds = 16, drift = 0): number[] {
  const out: number[] = [];
  for (let i = 0; i < seconds / DT; i++) {
    const t = i * DT;
    const muted = t >= down && t < up;
    const share = muted ? 0 : p;
    // The stage, the crowd and the room stay; the song drifts by `drift` dB per second throughout.
    out.push(10 * Math.log10(share + (1 - p) + 1e-9) + drift * t);
  }
  return out;
}

describe("the stage check", () => {
  it("reads a PA that carries nearly everything", () => {
    const fall = muteFall(room(0.97, 5.6, 8.4), DT, 5);
    expect(fall).toBeCloseTo(-10 * Math.log10(0.03), 1);
    expect(judgeStageCheck([fall as number, fall as number, fall as number]).verdict).toBe("pa");
  });

  it("reads a room where most of the sound comes off the stage", () => {
    const fall = muteFall(room(0.25, 5.8, 8.8), DT, 5) as number;
    const result = judgeStageCheck([fall, fall, fall]);
    expect(result.paShare).toBeCloseTo(0.25, 2);
    expect(result.verdict).toBe("stage");
  });

  it("is not fooled by the song getting louder through the mute", () => {
    // The song rises 0.5 dB a second: read against one side only, that would hide 1.5 dB of the fall.
    const fall = muteFall(room(0.25, 5.5, 8.0, 16, 0.5), DT, 5) as number;
    expect(1 - Math.pow(10, -fall / 10)).toBeCloseTo(0.25, 1);
  });

  it("keeps the middle mute, so one odd bar does not decide it", () => {
    expect(judgeStageCheck([6, 1.2, 1.3]).verdict).toBe("stage");
    expect(judgeStageCheck([6, 1.2]).verdict).toBe("unclear");
  });

  it("needs the levels on both sides of the mute", () => {
    expect(muteFall(room(0.5, 1, 3, 6), DT, 1)).toBeNull();
  });
});
