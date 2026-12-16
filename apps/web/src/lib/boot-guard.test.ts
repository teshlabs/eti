import { describe, expect, it, vi } from "vitest";
import { bootWithRollback, type BootUpdater } from "./boot-guard";

function fakeUpdater(): BootUpdater {
  return {
    notifyAppReady: vi.fn(async () => ({})),
    reset: vi.fn(async () => undefined),
  };
}

describe("bootWithRollback", () => {
  it("notifies the native layer the app is ready when mounting succeeds", async () => {
    const updater = fakeUpdater();
    const mountApp = vi.fn();
    await bootWithRollback(mountApp, updater);
    expect(mountApp).toHaveBeenCalledOnce();
    expect(updater.notifyAppReady).toHaveBeenCalledOnce();
    expect(updater.reset).not.toHaveBeenCalled();
  });

  it("rolls back to the last successful bundle when mounting throws, and never confirms readiness", async () => {
    const updater = fakeUpdater();
    const mountApp = vi.fn(() => {
      throw new Error("boot failure in the new bundle");
    });
    await bootWithRollback(mountApp, updater);
    expect(updater.reset).toHaveBeenCalledWith({ toLastSuccessful: true });
    expect(updater.notifyAppReady).not.toHaveBeenCalled();
  });
});
