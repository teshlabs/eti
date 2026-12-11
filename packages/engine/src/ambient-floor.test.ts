import { describe, expect, it } from "vitest";
import { createAmbientFloor, MIN_FLOOR_FRAMES } from "./ambient-floor";

const frames = (n: number, db: number): number[] => Array.from({ length: n }, () => db);

describe("ambient floor", () => {
  it("says nothing until ten seconds of room have been heard", () => {
    const f = createAmbientFloor();
    f.push(frames(MIN_FLOOR_FRAMES - 1, -70), false);
    expect(f.floorDbfs()).toBeNull();
    f.push(frames(1, -70), false);
    expect(f.floorDbfs()).toBe(-70);
  });

  it("is the 5th percentile: 5% quiet frames set it, one dropout does not", () => {
    const f = createAmbientFloor();
    // 1000 frames: 60 at -80 (6%), the rest at -50. The 5th percentile is the quiet group.
    f.push([...frames(60, -80), ...frames(940, -50)], false);
    expect(f.floorDbfs()).toBe(-80);
    const g = createAmbientFloor();
    g.push([...frames(10, -80), ...frames(990, -50)], false);
    expect(g.floorDbfs()).toBe(-50);
  });

  it("skips clipped and handled frames, and digital silence", () => {
    const f = createAmbientFloor();
    f.push(frames(200, -60), false);
    f.push(frames(500, -90), true);
    f.push(frames(500, -140), false);
    expect(f.floorDbfs()).toBe(-60);
    expect(f.frames()).toBe(200);
  });

  it("forgets what is older than ten minutes", () => {
    const f = createAmbientFloor();
    f.push(frames(6000, -85), false);
    expect(f.floorDbfs()).toBe(-85);
    f.push(frames(6000, -55), false);
    f.floorDbfs();
    f.push(frames(10, -55), false);
    expect(f.floorDbfs()).toBe(-55);
  });

  it("starts again after reset", () => {
    const f = createAmbientFloor();
    f.push(frames(300, -60), false);
    f.reset();
    expect(f.floorDbfs()).toBeNull();
  });

  it("is not a floor when the room never got quiet: a steady loud level is no quiet stretch", () => {
    const f = createAmbientFloor();
    f.push([...frames(500, -20), ...frames(500, -22)], false);
    expect(f.quietSeen()).toBe(false);
    expect(f.floorIsQuiet()).toBe(false);
  });

  it("sees a quiet stretch when the 5th percentile is more than 6 dB under the median", () => {
    const f = createAmbientFloor();
    f.push([...frames(100, -80), ...frames(900, -50)], false);
    expect(f.quietSeen()).toBe(true);
    expect(f.floorDbfs()).toBe(-80);
  });

  it("falls back to the soundcheck silence while the room has shown none, and a quiet stretch of its own wins", () => {
    const f = createAmbientFloor();
    f.seed(-72);
    expect(f.floorIsQuiet()).toBe(true);
    expect(f.floorDbfs()).toBe(-72);
    f.push([...frames(500, -20), ...frames(500, -22)], false);
    expect(f.floorDbfs()).toBe(-72);
    f.push(frames(200, -80), false);
    f.push(frames(900, -20), false);
    expect(f.floorDbfs()).toBe(-80);
  });
});
