// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { forButton, forFixResult, installToggleHaptics, light, setHapticDriver, setHapticsEnabled, tick, warning } from "./haptics";

function driver() {
  return { selection: vi.fn(async () => {}), light: vi.fn(async () => {}), medium: vi.fn(async () => {}), heavy: vi.fn(async () => {}), success: vi.fn(async () => {}), warning: vi.fn(async () => {}) };
}

describe("haptics", () => {
  afterEach(() => {
    setHapticDriver();
    setHapticsEnabled(true);
  });

  it("presses harder the more a button matters", () => {
    const d = driver();
    setHapticDriver(d);
    forButton("quiet");
    forButton("secondary");
    forButton("primary");
    forButton("act");
    forButton("danger");
    forButton("danger-quiet");
    expect(d.light).toHaveBeenCalledTimes(3);
    expect(d.medium).toHaveBeenCalledTimes(2);
    expect(d.heavy).toHaveBeenCalledTimes(1);
  });

  it("stays still when vibration is turned off in Settings", () => {
    const d = driver();
    setHapticDriver(d);
    setHapticsEnabled(false);
    tick();
    forButton("danger");
    forFixResult("helped");
    expect(d.selection).not.toHaveBeenCalled();
    expect(d.heavy).not.toHaveBeenCalled();
    expect(d.success).not.toHaveBeenCalled();
  });

  it("maps each gesture to its feel", () => {
    const d = driver();
    setHapticDriver(d);
    tick();
    light();
    warning();
    expect(d.selection).toHaveBeenCalledOnce();
    expect(d.light).toHaveBeenCalledOnce();
    expect(d.warning).toHaveBeenCalledOnce();
  });

  it("confirms a helped fix with success and everything else with a warning", () => {
    const d = driver();
    setHapticDriver(d);
    forFixResult("helped");
    forFixResult("worse");
    forFixResult("no-change");
    forFixResult("unclear");
    forFixResult(undefined);
    expect(d.success).toHaveBeenCalledTimes(1);
    expect(d.warning).toHaveBeenCalledTimes(3);
  });

  it("never throws when the device has no haptics", () => {
    setHapticDriver({ ...driver(), selection: () => Promise.reject(new Error("none")), light: () => { throw new Error("none"); } });
    expect(() => { tick(); light(); }).not.toThrow();
  });

  it("gives switches a light impact and leaves other taps alone", () => {
    const d = driver();
    setHapticDriver(d);
    const root = document.createElement("div");
    root.innerHTML = '<button role="switch" id="s"><span id="inner"></span></button><button id="b"></button>';
    document.body.append(root);
    const off = installToggleHaptics(document);
    root.querySelector<HTMLElement>("#inner")!.click();
    root.querySelector<HTMLElement>("#b")!.click();
    expect(d.light).toHaveBeenCalledOnce();
    off();
    root.querySelector<HTMLElement>("#s")!.click();
    expect(d.light).toHaveBeenCalledOnce();
    root.remove();
  });
});
