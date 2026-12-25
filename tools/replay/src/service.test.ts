import { describe, expect, it } from "vitest";
import { SUNDAY, calibrate, runService, type ServiceRun } from "./service";

// A whole service replayed through the real chain takes a while; it is done once and read many times.
let plain: ServiceRun;
let restarted: ServiceRun;
const offset = calibrate();

describe("a full synthetic service", () => {
  it("replays to the end without a crash and in far less than real time", () => {
    plain = runService(SUNDAY, offset);
    expect(plain.audioSeconds).toBeCloseTo(660, 0);
    expect(plain.elapsedSeconds).toBeLessThan(plain.audioSeconds / 5);
  }, 120_000);

  it("reports the length and the moments in order", () => {
    const r = plain.report;
    expect(r.durationSeconds).toBeGreaterThan(655);
    expect(r.durationSeconds).toBeLessThan(661);
    expect(r.segments.map((s) => s.label)).toEqual(["Worship", "Speaking"]);
    const [worship, speaking] = r.segments;
    expect(worship?.to).toBeCloseTo(300, -1);
    expect(speaking?.to).toBeCloseTo(660, -1);
  });

  it("reads the levels the script put in", () => {
    const s = plain.snapshot;
    // 60 s at 97 dB is over the worship range and over the 95 dB ceiling; a little more comes from the rings, which are loud.
    expect(s.tooLoudSeconds).toBeGreaterThan(55);
    expect(s.tooLoudSeconds).toBeLessThan(90);
    expect(s.overCeilingSeconds).toBeGreaterThan(55);
    expect(plain.report.inRangeShare).toBeGreaterThan(0.85);
    expect(plain.report.inRangeShare).toBeLessThan(0.94);
    // The loudest point is in the loud scene or at a ring peak, never in the quiet parts.
    expect(plain.report.loudest?.db).toBeGreaterThanOrEqual(96);
    // A scene's level, read back from the line the report draws: speaking is 76 dB.
    const speakingPoints = plain.report.series.filter(([t]) => t > 330 && t < 380);
    for (const [, db] of speakingPoints) expect(Math.abs(db - 76)).toBeLessThan(2);
  });

  it("catches both rings, at the right times and pitches", () => {
    const rings = plain.report.rings;
    expect(rings).toHaveLength(2);
    expect(rings[0]?.t).toBeGreaterThan(300 + 100 - 2);
    expect(rings[0]?.t).toBeLessThan(300 + 100 + 15);
    expect(Math.abs((rings[0]?.hz ?? 0) - 2500)).toBeLessThan(60);
    expect(rings[1]?.t).toBeGreaterThan(500 + 40 - 2);
    expect(rings[1]?.t).toBeLessThan(500 + 40 + 15);
    expect(Math.abs((rings[1]?.hz ?? 0) - 2540)).toBeLessThan(60);
  });

  it("gives the heavy bass first, listens, and reports the fix as helped", () => {
    expect(plain.advice[0]?.problemId).toBe("low-end-too-heavy");
    expect(plain.advice[0]?.instruction).toMatch(/sub/i);
    expect(plain.report.fixes).toHaveLength(1);
    expect(plain.report.fixes[0]?.result).toBe("Helped");
    expect(plain.report.fixes[0]?.what).toMatch(/sub/i);
    // Advised after the problem had lasted a while, then done five seconds later.
    expect(plain.report.fixes[0]?.t).toBeGreaterThan(10);
    expect(plain.report.fixes[0]?.t).toBeLessThan(60);
    expect(plain.report.stats[2]?.value).toBe("1 of 1");
  });

  it("puts feedback first when a mic rings", () => {
    const first = plain.advice.find((a) => a.t > 400);
    expect(first?.problemId).toBe("feedback-active");
  });

  it("builds next Sunday's list from the rings and nothing invented", () => {
    const list = plain.report.nextSunday;
    expect(list[0]).toMatch(/Something rang 2 times near 2\.5 kHz/);
    // The bass was fixed within a minute, so it is not carried over as a standing problem.
    expect(list.some((x) => /sub/i.test(x))).toBe(false);
    expect(list.length).toBeLessThanOrEqual(5);
  });

  it("counts the ears honestly: a short service at about 80 dB uses very little of the day", () => {
    expect(plain.report.ears.word).toBe("Safe");
    expect(plain.report.ears.fraction).toBeGreaterThan(0.01);
    expect(plain.report.ears.fraction).toBeLessThan(0.2);
  });

  it("gives the same report after the engine is restarted halfway", () => {
    restarted = runService({ ...SUNDAY, restartAt: 400 }, offset);
    const a = plain.report;
    const b = restarted.report;
    expect(restarted.snapshot.restarts).toBe(1);
    // The service clock carries on across the restart, give or take the second lost to it.
    expect(Math.abs(b.durationSeconds - a.durationSeconds)).toBeLessThan(4);
    expect(b.segments.map((s) => s.label)).toEqual(a.segments.map((s) => s.label));
    expect(Math.abs((b.inRangeShare ?? 0) - (a.inRangeShare ?? 0))).toBeLessThan(0.03);
    expect(b.rings).toHaveLength(a.rings.length);
    expect(b.fixes.map((f) => f.result)).toEqual(a.fixes.map((f) => f.result));
    expect(b.nextSunday[0]).toBe(a.nextSunday[0]);
  }, 120_000);
});

describe("one loud moment is not a problem", () => {
  it("does not start a fix for a drum fill or one loud note, but does for the same low sound that stays", () => {
    // The same 80 Hz push, 18 dB over the bed: for 2 seconds it is a fill, for 20 it is a boomy room.
    const fill = runService({ volunteerDelaySeconds: 5, scenes: [{ seconds: 60, moment: "worship", db: 84, burst: { at: 20, seconds: 2, boomDb: 18 } }] }, offset);
    expect(fill.advice).toEqual([]);
    const note = runService({ volunteerDelaySeconds: 5, scenes: [{ seconds: 60, moment: "worship", db: 84, burst: { at: 20, seconds: 3, boomDb: 18 } }] }, offset);
    expect(note.advice).toEqual([]);
    const stays = runService({ volunteerDelaySeconds: 5, scenes: [{ seconds: 60, moment: "worship", db: 84, burst: { at: 20, seconds: 20, boomDb: 18 } }] }, offset);
    expect(stays.advice[0]?.problemId).toBe("low-end-too-heavy");
  }, 120_000);
});

describe("a fix is judged once the meter has caught up", () => {
  it("says That helped after the main is turned down 3 dB for the ears, though the day's dose only grows", () => {
    // The dose can never drop within a service, so it cannot show a fix; the overall level stands in.
    const run = runService({ volunteerDelaySeconds: 5, startDose: 0.7, levelAfterFixDb: -3, scenes: [{ seconds: 90, moment: "praise", db: 84 }] }, offset);
    expect(run.advice[0]?.problemId).toBe("ear-exposure-high");
    expect(run.report.fixes).toHaveLength(1);
    expect(run.report.fixes[0]?.result).toBe("Helped");
  }, 120_000);

  it("waits about twenty seconds before judging a compressor on a swinging speaker", () => {
    const run = runService({ volunteerDelaySeconds: 5, swingAfterFix: 1, scenes: [{ seconds: 120, moment: "speaking", db: 76, swingDb: 7, speech: true }] }, offset);
    expect(run.advice[0]?.problemId).toBe("speech-level-swinging");
    const fix = run.report.fixes[0];
    expect(fix?.result).toBe("Helped");
    const checked = run.finalDecision.log.find((e) => e.kind === "result");
    expect(checked).toBeTruthy();
    // From the tap to the verdict: the swing is read over twenty seconds, so a shorter wait would judge a half-moved number.
    const waited = (checked?.timeSeconds ?? 0) - (run.didItAt ?? 0);
    expect(waited).toBeGreaterThanOrEqual(18);
    expect(waited).toBeLessThanOrEqual(22);
  }, 120_000);
});

describe("advice that would contradict itself is held back", () => {
  it("fixes the boom before raising a room that is also too quiet", () => {
    const run = runService({ volunteerDelaySeconds: 5, scenes: [{ seconds: 70, moment: "worship", db: 62, boomDb: 18 }] }, offset);
    expect(run.advice[0]?.problemId).toBe("low-end-too-heavy");
    expect(run.advice.some((a) => a.problemId === "too-quiet-for-moment")).toBe(false);
  }, 120_000);

  it("does not raise the main for 30 seconds after a ring clears", () => {
    const scene = { seconds: 80, moment: "worship" as const, db: 62 };
    const calm = runService({ volunteerDelaySeconds: 5, scenes: [scene] }, offset);
    const early = calm.advice.find((a) => a.problemId === "too-quiet-for-moment");
    expect(early, "without a ring the quiet room is raised").toBeDefined();
    const rung = runService({ volunteerDelaySeconds: 1000, scenes: [{ ...scene, ringAt: 1, ringHz: 2500 }] }, offset);
    const ring = rung.report.rings[0];
    expect(ring).toBeDefined();
    const raised = rung.advice.find((a) => a.problemId === "too-quiet-for-moment");
    expect(raised, "the quiet room is still raised in the end").toBeDefined();
    expect(raised?.t ?? 0).toBeGreaterThanOrEqual((ring?.t ?? 0) + 30);
  }, 120_000);
});
