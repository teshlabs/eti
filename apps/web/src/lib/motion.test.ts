import { describe, expect, it } from "vitest";
import { createMotionWindow, watchMotion } from "./motion";

describe("how much the phone is moving", () => {
  it("reads near zero for a phone lying still, whichever way up", () => {
    const m = createMotionWindow();
    for (let i = 0; i < 60; i++) m.add(i / 60, 0, 0.05 * Math.sin(i), 9.81);
    expect(m.spread()).toBeLessThan(0.1);
  });

  it("reads over 1 m/s² for a phone being carried", () => {
    const m = createMotionWindow();
    // Steps about twice a second shake the size of the acceleration by a few m/s².
    for (let i = 0; i < 60; i++) m.add(i / 60, 1.5 * Math.sin((2 * Math.PI * 2 * i) / 60), 0.5, 9.81 + 2.5 * Math.sin((2 * Math.PI * 2 * i) / 60));
    expect(m.spread()).toBeGreaterThan(1);
  });

  it("forgets readings older than a second, and says nothing with too few", () => {
    const m = createMotionWindow();
    expect(m.spread()).toBeNull();
    for (let i = 0; i < 30; i++) m.add(i / 30, 0, 0, 9.81 + (i % 2 ? 4 : -4));
    for (let i = 0; i < 60; i++) m.add(1 + i / 60, 0, 0, 9.81);
    expect(m.spread()).toBeLessThan(0.1);
  });

  it("listens to the page's motion events and stops on request", () => {
    const handlers: Array<(e: Event) => void> = [];
    const target = {
      addEventListener: (_: string, h: (e: Event) => void) => handlers.push(h),
      removeEventListener: (_: string, h: (e: Event) => void) => handlers.splice(handlers.indexOf(h), 1),
    } as unknown as Window;
    const m = createMotionWindow();
    let t = 0;
    const stop = watchMotion(target, m, () => (t += 0.02));
    for (let i = 0; i < 10; i++) handlers[0]?.({ accelerationIncludingGravity: { x: 0, y: 0, z: 9.8 } } as unknown as Event);
    expect(m.spread()).not.toBeNull();
    stop();
    expect(handlers).toHaveLength(0);
  });
});
