import { describe, expect, it } from "vitest";
import { createSpringDriver, isSettled, sampleCurve, SPRING_PUSH, SPRING_SHEET, springCurve, stepSpring } from "./spring";

describe("spring", () => {
  it("settles on its target", () => {
    let s = { value: 0, velocity: 0 };
    for (let i = 0; i < 200; i++) s = stepSpring(s, 1, SPRING_PUSH, 1 / 60);
    expect(isSettled(s, 1)).toBe(true);
  });

  it("critically damped never passes its target", () => {
    let s = { value: 0, velocity: 0 };
    let peak = 0;
    for (let i = 0; i < 200; i++) {
      s = stepSpring(s, 1, SPRING_PUSH, 1 / 60);
      peak = Math.max(peak, s.value);
    }
    expect(peak).toBeLessThanOrEqual(1.0005);
  });

  it("the sheet spring overshoots a little, under 3 percent", () => {
    const { samples } = springCurve(SPRING_SHEET);
    const peak = Math.max(...samples);
    expect(peak).toBeGreaterThan(1.0);
    expect(peak).toBeLessThan(1.03);
  });

  it("a damped spring matches the analytic decay envelope", () => {
    // Underdamped oscillator from x=1 at rest towards 0: amplitude decays as exp(-damping/(2 mass) t).
    const config = { stiffness: 400, damping: 8, mass: 1 };
    let s = { value: 1, velocity: 0 };
    const t = 0.5;
    for (let i = 0; i < t * 240; i++) s = stepSpring(s, 0, config, 1 / 240);
    const w = Math.sqrt(400 - 16);
    const expected = Math.exp(-4 * t) * (Math.cos(w * t) + (4 / w) * Math.sin(w * t));
    expect(s.value).toBeCloseTo(expected, 2);
  });

  it("is stable at any frame length", () => {
    let s = { value: 0, velocity: 0 };
    for (let i = 0; i < 40; i++) s = stepSpring(s, 1, SPRING_PUSH, 0.5);
    expect(Number.isFinite(s.value)).toBe(true);
    expect(Math.abs(s.value - 1)).toBeLessThan(0.01);
  });

  it("curves run 0 to 1, in under half a second for pushes", () => {
    const { samples, durationMs } = springCurve(SPRING_PUSH);
    expect(samples[0]).toBe(0);
    expect(samples[samples.length - 1]).toBe(1);
    expect(durationMs).toBeLessThan(500);
    expect(sampleCurve(samples, 0)).toBe(0);
    expect(sampleCurve(samples, 1)).toBe(1);
    expect(sampleCurve(samples, 0.5)).toBeGreaterThan(0.5);
  });
});

function fakeRaf() {
  let queue: Array<(now: number) => void> = [];
  let now = 0;
  return {
    raf: (cb: (n: number) => void) => (queue.push(cb), queue.length),
    caf: () => { queue = []; },
    frames(n: number) {
      for (let i = 0; i < n; i++) {
        const q = queue;
        queue = [];
        now += 16;
        q.forEach((cb) => cb(now));
      }
    },
  };
}

describe("spring driver", () => {
  it("reverses cleanly: a retarget mid-flight keeps its velocity and never jumps", () => {
    const f = fakeRaf();
    const values: number[] = [];
    const d = createSpringDriver(0, SPRING_PUSH, (v) => values.push(v), { raf: f.raf, caf: f.caf });
    d.set(1);
    f.frames(8);
    const before = d.value;
    const velocity = d.velocity;
    expect(velocity).toBeGreaterThan(0);
    d.set(0);
    expect(d.velocity).toBe(velocity);
    f.frames(1);
    // One frame later it has moved a frame's worth, not teleported.
    expect(Math.abs(d.value - before)).toBeLessThan(0.15);
    f.frames(80);
    expect(d.value).toBe(0);
  });

  it("with reduced motion the value arrives at once", () => {
    const f = fakeRaf();
    const values: number[] = [];
    const d = createSpringDriver(0, SPRING_PUSH, (v) => values.push(v), { reduced: true, raf: f.raf, caf: f.caf });
    d.set(1);
    expect(values).toEqual([1]);
  });

  it("jump holds the value with no motion, for a finger on it", () => {
    const f = fakeRaf();
    const d = createSpringDriver(0, SPRING_PUSH, () => undefined, { raf: f.raf, caf: f.caf });
    d.set(1);
    f.frames(3);
    d.jump(0.4);
    f.frames(5);
    expect(d.value).toBe(0.4);
  });
});
