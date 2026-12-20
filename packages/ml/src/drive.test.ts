import { describe, expect, it } from "vitest";
import { CLASS_COUNT } from "./recognise";
import { classIndex } from "./classes";
import { DRIVE_CENTRE, createDriveTracker, driveFromMoods } from "./drive";

function moods(values: Record<string, number>): Float32Array {
  const s = new Float32Array(CLASS_COUNT);
  for (const [name, v] of Object.entries(values)) s[classIndex(name)] = v;
  return s;
}

const driving = moods({ "Exciting music": 0.3, "Dance music": 0.2, "Tender music": 0.02, Lullaby: 0.01 });
const mellow = moods({ "Exciting music": 0.01, "Dance music": 0.005, "Tender music": 0.2, Lullaby: 0.15 });

describe("how driving the music is", () => {
  it("is even at the fitted centre and leans the right way on each side", () => {
    const at = Math.exp(DRIVE_CENTRE);
    expect(driveFromMoods(at * 0.1 + (at - 1) * 1e-3, 0.1)).toBeCloseTo(0.5, 2);
    expect(driveFromMoods(0.4, 0.02)).toBeGreaterThan(0.9);
    expect(driveFromMoods(0.01, 0.3)).toBeLessThan(0.1);
  });

  it("reads a band pushing as driving and a soft worship pad as mellow", () => {
    const a = createDriveTracker();
    let d = 0;
    for (let t = 0; t < 10; t += 0.5) d = a.push(t, driving);
    expect(d).toBeGreaterThan(0.8);
    const b = createDriveTracker();
    for (let t = 0; t < 10; t += 0.5) d = b.push(t, mellow);
    expect(d).toBeLessThan(0.2);
  });

  it("is not moved by one loud moment in a mellow song", () => {
    const tracker = createDriveTracker();
    let d = 0;
    for (let t = 0; t < 20; t += 0.5) d = tracker.push(t, t === 15 ? driving : mellow);
    expect(d).toBeLessThan(0.5);
  });

  it("follows a change of song within seconds, not minutes", () => {
    const tracker = createDriveTracker();
    for (let t = 0; t < 30; t += 0.5) tracker.push(t, driving);
    let t = 30;
    let d = 1;
    while (d >= 0.5 && t < 120) {
      d = tracker.push(t, mellow);
      t += 0.5;
    }
    expect(t - 30).toBeLessThan(20);
  });

  it("starts again after a reset", () => {
    const tracker = createDriveTracker();
    for (let t = 0; t < 10; t += 0.5) tracker.push(t, driving);
    tracker.reset();
    expect(tracker.push(0, mellow)).toBeLessThan(0.2);
  });
});
