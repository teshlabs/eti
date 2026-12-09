import { describe, expect, it } from "vitest";
import { createWatchdog } from "./watchdog";

/** Runs a clock in 100 ms steps, with frames arriving every step until `stopAt` and again after the restart. */
function run(options: { stopAt: number; restartTakes: number; until: number; failFirst?: number }) {
  let restartCalls = 0;
  let restartDoneAt: number | null = null;
  let failures = options.failFirst ?? 0;
  let now = 0;
  const dog = createWatchdog(() => {
    restartCalls += 1;
    restartDoneAt = now + options.restartTakes;
  });
  let nowTicks = 0;
  for (nowTicks = 0; nowTicks <= options.until * 10; nowTicks++) {
    now = nowTicks / 10;
    if (restartDoneAt !== null && now >= restartDoneAt) {
      if (failures > 0) {
        failures -= 1;
        restartDoneAt = null;
        dog.failed(now);
      } else {
        restartDoneAt = null;
        dog.restarted(now);
      }
    }
    if (now < options.stopAt || dog.state() === "running" && dog.count() > 0) dog.beat(now);
    dog.check(now);
  }
  return { dog, restartCalls };
}

describe("watchdog", () => {
  it("does nothing while frames keep arriving", () => {
    const { dog, restartCalls } = run({ stopAt: 100, restartTakes: 0.3, until: 20 });
    expect(restartCalls).toBe(0);
    expect(dog.state()).toBe("running");
  });

  it("restarts within the two seconds the plan allows, after a stall of one second", () => {
    const { dog, restartCalls } = run({ stopAt: 5, restartTakes: 0.5, until: 12 });
    expect(restartCalls).toBe(1);
    expect(dog.count()).toBe(1);
    expect(dog.state()).toBe("running");
    // From the last frame to listening again: one second to notice and half a second to reopen.
    expect(dog.lastOutageSeconds()).toBeLessThanOrEqual(2);
    expect(dog.lastOutageSeconds()).toBeGreaterThan(1);
  });

  it("tries again after a failed restart and succeeds", () => {
    const { dog, restartCalls } = run({ stopAt: 5, restartTakes: 0.2, until: 20, failFirst: 1 });
    expect(restartCalls).toBe(2);
    expect(dog.state()).toBe("running");
    expect(dog.count()).toBe(1);
  });

  it("gives up after three failed restarts and asks the person", () => {
    const { dog, restartCalls } = run({ stopAt: 5, restartTakes: 0.2, until: 30, failFirst: 5 });
    expect(restartCalls).toBe(3);
    expect(dog.state()).toBe("gave-up");
  });

  it("starts again when the person asks for a retry", () => {
    const dog = createWatchdog(() => {});
    dog.beat(0);
    dog.check(2);
    dog.failed(2);
    dog.check(3.5);
    dog.failed(3.5);
    dog.check(5);
    dog.failed(5);
    expect(dog.state()).toBe("gave-up");
    dog.reset(6);
    expect(dog.state()).toBe("running");
  });
});
