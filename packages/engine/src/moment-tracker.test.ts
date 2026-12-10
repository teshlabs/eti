import { describe, expect, it } from "vitest";
import { MOMENTS, type Moment, type MomentScores } from "@eti/ml";
import { createMomentTracker } from "./moment-tracker";

/** A frame where one moment holds most of the share, like a recogniser result. */
function frame(moment: Moment, strength = 0.7): MomentScores {
  const rest = (1 - strength) / (MOMENTS.length - 1);
  const out = {} as MomentScores;
  for (const m of MOMENTS) out[m] = m === moment ? strength : rest;
  return out;
}
/** The recogniser makes a result every 0.48 s, the first at 0.975 s. */
const STEP = 0.48;
const START = 0.975;

function run(tracker: ReturnType<typeof createMomentTracker>, moment: Moment, from: number, seconds: number, strength = 0.7) {
  let last = tracker.state();
  for (let t = from; t < from + seconds; t += STEP) last = tracker.update(t, frame(moment, strength));
  return last;
}

describe("moment tracker timing", () => {
  it("makes a first guess on the first result, inside one second", () => {
    const t = createMomentTracker();
    const s = t.update(START, frame("praise"));
    expect(START).toBeLessThan(1);
    expect(s.moment).toBe("praise");
    expect(s.status).toBe("guess");
  });

  it("confirms inside three seconds", () => {
    const t = createMomentTracker();
    let confirmedAt: number | null = null;
    for (let at = START; at < 6; at += STEP) {
      if (t.update(at, frame("worship")).status === "confirmed" && confirmedAt === null) confirmedAt = at;
    }
    expect(confirmedAt).not.toBeNull();
    expect(confirmedAt as number).toBeLessThanOrEqual(3);
  });

  it("changes its mind freely while still only a guess", () => {
    const t = createMomentTracker();
    t.update(START, frame("choir", 0.4));
    const s = run(t, "praise", START + STEP, 1.4, 0.8);
    expect(s.moment).toBe("praise");
  });
});

describe("moment tracker hysteresis", () => {
  function confirmed(moment: Moment) {
    const t = createMomentTracker();
    run(t, moment, START, 6);
    return t;
  }

  it("is not flipped by a drum fill of a second or two", () => {
    const t = confirmed("worship");
    run(t, "praise", 7, 2, 0.9);
    const s = run(t, "worship", 9, 4);
    expect(s.moment).toBe("worship");
    expect(s.status).toBe("confirmed");
  });

  it("is not flipped by a short spoken line in praise", () => {
    const t = confirmed("praise");
    run(t, "sermon", 7, 6, 0.9);
    expect(t.state().moment).toBe("praise");
    expect(run(t, "praise", 13, 4).moment).toBe("praise");
  });

  it("does switch when the change is real and lasts", () => {
    const t = confirmed("praise");
    const s = run(t, "worship", 7, 14, 0.8);
    expect(s.moment).toBe("worship");
    expect(s.status).toBe("confirmed");
  });

  it("goes quiet faster than it changes between musical moments", () => {
    const t = confirmed("praise");
    expect(run(t, "silence-crowd", 7, 6, 0.9).moment).toBe("silence-crowd");
  });

  it("does not switch on a close call", () => {
    const t = confirmed("worship");
    // Praise is ahead but not by the margin.
    const near: MomentScores = { ...frame("worship", 0.4), praise: 0.42 };
    let last = t.state();
    for (let at = 7; at < 30; at += STEP) last = t.update(at, near);
    expect(last.moment).toBe("worship");
  });
});

describe("notices or sermon", () => {
  it("calls a short run of speech after music the notices, and a long one the sermon", () => {
    const t = createMomentTracker();
    run(t, "praise", START, 8);
    run(t, "sermon", 9, 12, 0.85);
    expect(t.state().moment).toBe("announcements");
    const later = run(t, "sermon", 21, 260, 0.85);
    expect(later.moment).toBe("sermon");
  });

  it("starts the speech clock again after music", () => {
    const t = createMomentTracker();
    run(t, "sermon", START, 300, 0.85);
    expect(t.state().moment).toBe("sermon");
    run(t, "worship", 300, 30, 0.85);
    run(t, "sermon", 330, 20, 0.85);
    expect(t.state().moment).toBe("announcements");
  });
});

describe("manual override", () => {
  it("holds what the person picked while still tracking what it hears", () => {
    const t = createMomentTracker();
    run(t, "praise", START, 6);
    t.setManual("prayer", 7);
    const s = run(t, "praise", 7.5, 10);
    expect(s.moment).toBe("prayer");
    expect(s.status).toBe("manual");
    expect(s.automatic).toBe("praise");
    expect(t.clearManual(18).moment).toBe("praise");
  });
});
