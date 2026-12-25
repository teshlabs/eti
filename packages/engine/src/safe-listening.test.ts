import { describe, expect, it } from "vitest";
import { SAFE_MARGIN_DB, WHO_LAEQ_15_DB, WHO_WINDOW_SECONDS, createSafeListening } from "./safe-listening";

function feed(levels: number[], ahead?: number) {
  const t = createSafeListening(ahead === undefined ? {} : { aheadSeconds: ahead });
  let last = t.push(levels[0] as number);
  for (let i = 1; i < levels.length; i++) last = t.push(levels[i] as number);
  return last;
}

const repeat = (db: number, seconds: number): number[] => Array.from({ length: seconds }, () => db);

describe("safe listening, WHO 15-minute average", () => {
  it("averages energy, not decibels: 10 minutes at 104 and 5 at 70 is about 102", () => {
    const r = feed([...repeat(104, 600), ...repeat(70, 300)]);
    expect(r.coveredSeconds).toBe(WHO_WINDOW_SECONDS);
    expect(r.laeq15Db).toBeCloseTo(10 * Math.log10((600 * 10 ** 10.4 + 300 * 10 ** 7) / 900), 6);
    expect(r.over).toBe(true);
  });

  it("forgets what is older than 15 minutes", () => {
    const r = feed([...repeat(110, 300), ...repeat(90, WHO_WINDOW_SECONDS)]);
    expect(r.laeq15Db).toBeCloseTo(90, 6);
    expect(r.over).toBe(false);
    expect(r.dropDb).toBe(0);
  });

  it("asks for no drop when the room can stay where it is", () => {
    expect(feed(repeat(96, WHO_WINDOW_SECONDS)).dropDb).toBe(0);
  });

  it("works out the drop that brings the average back under the limit over the next two minutes", () => {
    // 13 minutes at 95, then 2 minutes at 104: the next 2 minutes at L must end the window at 99.
    const r = feed([...repeat(95, 780), ...repeat(104, 120)], 120);
    const target = 10 ** ((WHO_LAEQ_15_DB - SAFE_MARGIN_DB) / 10);
    const stays = 660 * 10 ** 9.5 + 120 * 10 ** 10.4;
    const allowed = 10 * Math.log10((target * 900 - stays) / 120);
    expect(r.aheadSeconds).toBe(120);
    expect(r.dropDb).toBeCloseTo(104 - allowed, 6);
  });

  it("looks further ahead when two minutes cannot bring a long loud stretch under", () => {
    const r = feed(repeat(106, WHO_WINDOW_SECONDS), 120);
    expect(r.aheadSeconds).toBeGreaterThan(120);
    expect(r.dropDb).toBeGreaterThan(6);
  });

  it("checking the drop: holding the advised level for the stretch ends at the target", () => {
    const t = createSafeListening({ aheadSeconds: 120 });
    let r = t.push(102);
    for (let i = 1; i < 600; i++) r = t.push(102);
    const level = 102 - r.dropDb;
    const stretch = r.aheadSeconds;
    for (let i = 0; i < stretch; i++) r = t.push(level);
    // Over the whole window when it is full, or since listening began when it is not.
    expect(r.laeq15Db).toBeLessThanOrEqual(WHO_LAEQ_15_DB - SAFE_MARGIN_DB + 0.05);
  });

  it("refuses an impossible look-ahead", () => {
    expect(() => createSafeListening({ aheadSeconds: 0 })).toThrow(RangeError);
  });
});
