import { afterEach, describe, expect, it, vi } from "vitest";
import { closeTopOverlay, overlayCount, pushOverlay, resolveBack, setOverlayOpened } from "./back-stack";

const base = { overlays: 0, view: "main" as const, tab: "live" as const, reportOrigin: "home" as const };

describe("resolveBack", () => {
  it("closes an open sheet before anything else, even on a pushed screen", () => {
    expect(resolveBack({ ...base, overlays: 1, view: "mixer" })).toEqual({ kind: "overlay" });
  });
  it("pops a pushed screen next", () => {
    expect(resolveBack({ ...base, view: "mixer" })).toEqual({ kind: "step", step: { view: "setup" } });
    expect(resolveBack({ ...base, view: "report", tab: "reports", reportOrigin: "reports" })).toEqual({ kind: "step", step: { view: "reports" } });
  });
  it("returns a non-Live tab's top to the first tab", () => {
    expect(resolveBack({ ...base, view: "learn", tab: "learn" })).toEqual({ kind: "first-tab" });
    expect(resolveBack({ ...base, view: "reports", tab: "reports" })).toEqual({ kind: "first-tab" });
  });
  it("minimises only at the first tab's root", () => {
    expect(resolveBack(base)).toEqual({ kind: "minimise" });
  });
});

describe("overlay stack", () => {
  afterEach(() => { while (closeTopOverlay()) { /* drain */ } });
  it("closes the newest first, and unregistering removes it", () => {
    const a = vi.fn();
    const b = vi.fn();
    pushOverlay(a);
    const offB = pushOverlay(b);
    expect(overlayCount()).toBe(2);
    expect(closeTopOverlay()).toBe(true);
    expect(b).toHaveBeenCalledOnce();
    offB();
    expect(overlayCount()).toBe(1);
    expect(closeTopOverlay()).toBe(true);
    expect(a).toHaveBeenCalledOnce();
    expect(closeTopOverlay()).toBe(false);
  });
});

describe("an overlay opening", () => {
  it("is announced, so the browser's back guard is in place before back is pressed to close it", () => {
    const seen = vi.fn();
    setOverlayOpened(seen);
    const remove = pushOverlay(() => undefined);
    expect(seen).toHaveBeenCalledTimes(1);
    remove();
    setOverlayOpened(() => undefined);
  });
});
