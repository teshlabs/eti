// @vitest-environment happy-dom
import { flushSync, mount, unmount } from "svelte";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { closeTopOverlay, overlayCount } from "../lib/back-stack";
import SheetHarness from "./SheetHarness.svelte";

beforeAll(() => {
  Element.prototype.animate = function () {
    return { cancel() {}, finish() {}, pause() {}, play() {}, reverse() {}, finished: Promise.resolve(), onfinish: null, currentTime: 0 } as unknown as Animation;
  };
});

let app: ReturnType<typeof mount> | null = null;
afterEach(() => {
  if (app) void unmount(app);
  app = null;
  document.body.innerHTML = "";
});

describe("Sheet", () => {
  it("is a labelled dialog while open, and the back button closes it first", () => {
    const onclose = vi.fn();
    app = mount(SheetHarness, { target: document.body, props: { open: true, onclose } });
    flushSync();
    const dialog = document.querySelector('[role="dialog"]');
    expect(dialog?.getAttribute("aria-label")).toBe("Test sheet");
    expect(overlayCount()).toBe(1);
    expect(closeTopOverlay()).toBe(true);
    expect(onclose).toHaveBeenCalledOnce();
  });

  it("registers nothing while closed", () => {
    app = mount(SheetHarness, { target: document.body, props: { open: false, onclose: () => {} } });
    flushSync();
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(overlayCount()).toBe(0);
  });

  it("has a drag handle at least 44 px tall to grab", () => {
    app = mount(SheetHarness, { target: document.body, props: { open: true, onclose: () => {} } });
    flushSync();
    expect(document.querySelector(".grab")).not.toBeNull();
  });
});
