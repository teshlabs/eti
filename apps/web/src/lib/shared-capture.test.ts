import { describe, expect, it, vi } from "vitest";
import type { AnalysisFrame } from "@eti/engine";
import type { LiveCapture } from "./capture";
import { createCaptureShare } from "./shared-capture";

interface FakeCapture extends LiveCapture {
  emit(frame: AnalysisFrame): void;
  pressStop(): void;
  listeners: Set<(frame: AnalysisFrame) => void>;
  stopCount: number;
}

function fakeCapture(): FakeCapture {
  const listeners = new Set<(frame: AnalysisFrame) => void>();
  const stoppers = new Set<() => void>();
  const capture: FakeCapture = {
    kind: "native",
    report: {} as LiveCapture["report"],
    sampleRate: 48000,
    context: null,
    source: null,
    listeners,
    stopCount: 0,
    onFrame(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    tap: () => Promise.resolve(() => {}),
    stop() {
      capture.stopCount += 1;
    },
    onUserStop(listener) {
      stoppers.add(listener);
      return () => stoppers.delete(listener);
    },
    emit(frame) {
      listeners.forEach((l) => l(frame));
    },
    pressStop() {
      stoppers.forEach((l) => l());
    },
  };
  return capture;
}

const frame = { timeSeconds: 1 } as AnalysisFrame;

describe("createCaptureShare", () => {
  it("opens the capture once and lends it to a second screen", async () => {
    const real = fakeCapture();
    const open = vi.fn(() => Promise.resolve(real));
    const start = createCaptureShare(open);
    const live = await start();
    const calibrate = await start();
    expect(open).toHaveBeenCalledTimes(1);
    expect(calibrate.sampleRate).toBe(48000);
    expect(calibrate.kind).toBe("native");
    void live;
  });

  it("keeps the capture running when the borrowing screen stops", async () => {
    // The bug: Calibrate stopping the shared capture would end the service Live listens with.
    const real = fakeCapture();
    const start = createCaptureShare(() => Promise.resolve(real));
    const live = await start();
    const calibrate = await start();
    const heard: number[] = [];
    live.onFrame(() => heard.push(1));
    calibrate.onFrame(() => heard.push(2));
    calibrate.stop();
    expect(real.stopCount).toBe(0);
    real.emit(frame);
    expect(heard).toEqual([1]);
    live.stop();
    expect(real.stopCount).toBe(1);
  });

  it("releases a screen's listeners when it stops, even ones it did not remove itself", async () => {
    const real = fakeCapture();
    const start = createCaptureShare(() => Promise.resolve(real));
    const live = await start();
    const borrowed = await start();
    borrowed.onFrame(() => {});
    borrowed.onFrame(() => {});
    const userStop = vi.fn();
    borrowed.onUserStop?.(userStop);
    expect(real.listeners.size).toBe(2);
    borrowed.stop();
    expect(real.listeners.size).toBe(0);
    real.pressStop();
    expect(userStop).not.toHaveBeenCalled();
    void live;
  });

  it("stopping the same handle twice counts once", async () => {
    const real = fakeCapture();
    const start = createCaptureShare(() => Promise.resolve(real));
    const a = await start();
    const b = await start();
    b.stop();
    b.stop();
    expect(real.stopCount).toBe(0);
    a.stop();
    expect(real.stopCount).toBe(1);
  });

  it("opens a fresh capture after the last screen let go", async () => {
    const open = vi.fn(() => Promise.resolve(fakeCapture()));
    const start = createCaptureShare(open);
    (await start()).stop();
    await start();
    expect(open).toHaveBeenCalledTimes(2);
  });

  it("tries again after a failed start instead of handing out the failure", async () => {
    const open = vi
      .fn<() => Promise<LiveCapture>>()
      .mockRejectedValueOnce(new Error("denied"))
      .mockResolvedValueOnce(fakeCapture());
    const start = createCaptureShare(open);
    await expect(start()).rejects.toThrow("denied");
    await expect(start()).resolves.toBeDefined();
    expect(open).toHaveBeenCalledTimes(2);
  });
});
