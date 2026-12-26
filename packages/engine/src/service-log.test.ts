import { describe, expect, it } from "vitest";
import type { Moment } from "@eti/ml";
import type { LogEntry } from "./decide";
import { buildReport, formatClock, formatDuration } from "./report";
import { createServiceLog, type ServiceLog } from "./service-log";

interface Scene {
  from: number;
  to: number;
  moment: Moment;
  db: number | null;
  active?: string[];
}

function play(log: ServiceLog, scenes: Scene[], ringsAt: Record<number, number> = {}, offset = 0): void {
  for (const scene of scenes) {
    for (let t = scene.from; t < scene.to; t++) {
      const ring = Object.keys(ringsAt).map(Number).includes(t);
      log.push({ t: t - offset, splA: scene.db, moment: scene.moment, ringing: ring, ringHz: ring ? (ringsAt[t] as number) : null, dose: ((t + 1) / 600) * 0.4, activeProblems: scene.active ?? [] });
    }
  }
}

const SERVICE: Scene[] = [
  { from: 0, to: 120, moment: "worship", db: 86, active: ["low-end-too-heavy"] },
  { from: 120, to: 180, moment: "worship", db: 97, active: ["low-end-too-heavy"] },
  { from: 180, to: 200, moment: "worship", db: 86, active: ["low-end-too-heavy"] },
  { from: 200, to: 500, moment: "speaking", db: 76, active: ["low-end-too-heavy"] },
  { from: 500, to: 600, moment: "speaking", db: 71 },
];

describe("service log", () => {
  it("totals time in range, too loud and over the ceiling from what was measured", () => {
    const log = createServiceLog(1_000);
    play(log, SERVICE);
    const s = log.snapshot();
    expect(s.durationSeconds).toBeCloseTo(599, 0);
    expect(s.measuredSeconds).toBeCloseTo(600, 0);
    // 97 dB is above both the worship range (78 to 90) and the 95 dB ceiling for 60 seconds.
    expect(s.tooLoudSeconds).toBeCloseTo(60, 0);
    expect(s.overCeilingSeconds).toBeCloseTo(60, 0);
    expect(s.inRangeSeconds).toBeCloseTo(540, 0);
    expect(s.loudest?.db).toBe(97);
    expect(s.loudest?.t).toBeGreaterThanOrEqual(120);
    expect(s.tooLoudByMoment.worship).toBeCloseTo(60, 0);
  });

  it("makes one segment per moment in order", () => {
    const log = createServiceLog(0);
    play(log, SERVICE);
    expect(log.snapshot().segments.map((x) => x.moment)).toEqual(["worship", "speaking"]);
  });

  it("counts one ring episode however long the tone held", () => {
    const log = createServiceLog(0);
    const rings: Record<number, number> = {};
    for (let t = 300; t < 306; t++) rings[t] = 2500;
    rings[420] = 2600;
    play(log, SERVICE, rings);
    expect(log.snapshot().rings).toHaveLength(2);
  });

  it("ignores readings faster than one a second", () => {
    const log = createServiceLog(0);
    for (let i = 0; i < 50; i++) log.push({ t: i * 0.1, splA: 80, moment: "speaking", ringing: false, ringHz: null, dose: 0, activeProblems: [] });
    expect(log.snapshot().measuredSeconds).toBeLessThanOrEqual(6);
  });

  it("leaves level out when the phone is not calibrated", () => {
    const log = createServiceLog(0);
    play(log, [{ from: 0, to: 60, moment: "speaking", db: null }]);
    const r = buildReport(log.snapshot());
    expect(r.calibrated).toBe(false);
    expect(r.stats[0]?.value).toBe("--");
    expect(r.series).toEqual([]);
    expect(r.loudestSentence).toMatch(/not calibrated/);
  });

  it("carries on across an engine restart without sending the clock back", () => {
    const log = createServiceLog(0);
    play(log, [{ from: 0, to: 100, moment: "worship", db: 85 }]);
    const before = log.snapshot().durationSeconds;
    log.restarted();
    play(log, [{ from: 0, to: 50, moment: "worship", db: 85 }]);
    const after = log.snapshot();
    expect(after.durationSeconds).toBeGreaterThan(before + 49);
    expect(after.restarts).toBe(1);
    expect(after.segments).toHaveLength(1);
  });

  it("restores from a saved snapshot and keeps counting", () => {
    const a = createServiceLog(5);
    play(a, [{ from: 0, to: 100, moment: "worship", db: 85 }]);
    const saved = JSON.parse(JSON.stringify(a.snapshot()));
    const b = createServiceLog(0);
    b.restore(saved);
    play(b, [{ from: 0, to: 30, moment: "worship", db: 85 }]);
    const s = b.snapshot();
    expect(s.startedAt).toBe(5);
    expect(s.measuredSeconds).toBeCloseTo(130, 0);
    expect(s.durationSeconds).toBeGreaterThan(125);
  });

  it("copies the decision log once, shifting its times after a restart", () => {
    const log = createServiceLog(0);
    play(log, [{ from: 0, to: 100, moment: "worship", db: 85 }]);
    const entries: LogEntry[] = [{ timeSeconds: 40, kind: "done", problemId: "low-end-too-heavy", text: "Turn the sub down." }];
    log.syncFixes(entries);
    log.syncFixes(entries);
    expect(log.snapshot().fixes).toHaveLength(1);
    log.restarted();
    log.syncFixes([{ timeSeconds: 10, kind: "done", problemId: "x", text: "Again" }]);
    expect(log.snapshot().fixes[1]?.timeSeconds).toBeGreaterThan(100);
  });
});

describe("the report", () => {
  const fixes: LogEntry[] = [
    { timeSeconds: 30, kind: "advised", problemId: "low-end-too-heavy", text: "Turn the sub down." },
    { timeSeconds: 40, kind: "done", problemId: "low-end-too-heavy", text: "Turn the sub down." },
    { timeSeconds: 56, kind: "result", problemId: "low-end-too-heavy", text: "Turn the sub down.", result: "helped" },
    { timeSeconds: 250, kind: "done", problemId: "lowmid-buildup", text: "Cut the low-middle." },
    { timeSeconds: 270, kind: "result", problemId: "lowmid-buildup", text: "Cut the low-middle.", result: "no-change" },
    { timeSeconds: 450, kind: "done", problemId: "boxy-mids", text: "Cut the boxy band." },
  ];

  function report() {
    const log = createServiceLog(Date.UTC(2026, 11, 6, 9, 0));
    play(log, SERVICE, { 300: 2500, 420: 2600 });
    log.syncFixes(fixes);
    return buildReport(log.snapshot());
  }

  it("says how the service went in numbers that match the log", () => {
    const r = report();
    expect(r.calibrated).toBe(true);
    expect(r.inRangeShare).toBeCloseTo(0.9, 1);
    expect(r.stats.map((s) => s.value)).toEqual(["90%", "97 dB", "1 of 3", "2 times"]);
    expect(r.headline).toBe("A good service");
    expect(r.segments.map((s) => s.label)).toEqual(["Worship", "Speaking"]);
    expect(r.segments[0]?.range).toEqual({ low: 78, high: 90 });
  });

  it("pairs each fix with its result, and says when a result was never checked", () => {
    const r = report();
    expect(r.fixes.map((f) => [f.what, f.result])).toEqual([
      ["Turn the sub down.", "Helped"],
      ["Cut the low-middle.", "No change"],
      ["Cut the boxy band.", "Not checked"],
    ]);
  });

  it("puts the loudest moment in the report in words", () => {
    const r = report();
    expect(r.loudest?.db).toBe(97);
    expect(r.loudestSentence).toMatch(/^Loudest at 2 h? ?|^Loudest at 2 min: 97 dB/);
    expect(r.loudestSentence).toMatch(/Over 95 dB for about 1 min/);
  });

  it("builds next Sunday's list from the rings, the long problem and the failed fix", () => {
    const list = report().nextSunday;
    expect(list[0]).toMatch(/rang 2 times near 2\.5 kHz/);
    expect(list.some((x) => /Start the subs a little lower\. The low end ran heavy most of the service/.test(x))).toBe(true);
    expect(list.some((x) => /did not help/.test(x))).toBe(true);
    expect(list.length).toBeLessThanOrEqual(5);
  });

  it("keeps the level line short enough to draw, with the peak kept", () => {
    const log = createServiceLog(0);
    for (let t = 0; t < 3 * 3600; t++) log.push({ t, splA: t === 5000 ? 99 : 80, moment: "worship", ringing: false, ringHz: null, dose: 0, activeProblems: [] });
    const r = buildReport(log.snapshot());
    expect(r.series.length).toBeLessThanOrEqual(90);
    expect(Math.max(...r.series.map((p) => p[1]))).toBe(99);
  });

  it("reports ear use against the daily limit", () => {
    expect(report().ears.sentence).toMatch(/40% of a safe day\. Safe\./);
    const log = createServiceLog(0);
    log.push({ t: 1, splA: 90, moment: "worship", ringing: false, ringHz: null, dose: 1.3, activeProblems: [] });
    expect(buildReport(log.snapshot()).ears.word).toBe("Over the limit");
  });

  it("formats durations the way the design shows them", () => {
    expect(formatDuration(130 * 60)).toBe("2 h 10 min");
    expect(formatDuration(45 * 60)).toBe("45 min");
    expect(formatDuration(2 * 3600)).toBe("2 h");
    expect(formatClock(94 * 60)).toBe("1 h 34");
  });

  it("says a service with nothing wrong has nothing to change", () => {
    const log = createServiceLog(0);
    play(log, [{ from: 0, to: 300, moment: "speaking", db: 76 }]);
    const r = buildReport(log.snapshot());
    expect(r.nextSunday).toEqual(["Nothing to change. Keep this Sunday's settings as the starting point."]);
  });
});
