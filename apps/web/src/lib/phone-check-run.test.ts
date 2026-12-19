import { createProcessingTest } from "@eti/dsp";
import type { GuardIssue } from "@eti/engine";
import { describe, expect, it, vi } from "vitest";
import type { LiveCapture } from "./capture";
import { runPhoneCheck } from "./phone-check-run";
import type { SoundcheckIo } from "./soundcheck-flow";

/** A capture whose guard reports whatever `issuesNow` says at the moment a frame is sent. */
function fakeCapture(): { capture: LiveCapture; send: (issues: GuardIssue[]) => void } {
  const listeners = new Set<(frame: never) => void>();
  const capture = {
    kind: "browser",
    report: { processingOff: true },
    sampleRate: 48000,
    context: null,
    source: null,
    onFrame(listener: (frame: never) => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    tap: () => Promise.resolve(() => {}),
    stop: () => {},
  } as unknown as LiveCapture;
  const send = (issues: GuardIssue[]): void => {
    for (const l of listeners) l({ guard: { issues, levelDbfs: -40, confidence: 1 } } as never);
  };
  return { capture, send };
}

describe("phone check run", () => {
  // Daniel, 18 Dec 2026: the check kept saying "Mic may be covered". The guard was still judging while the
  // phone played its own 1 kHz test tone, and a pure 1 kHz tone with nothing above it looks like a covered mic.
  it("ignores what the guard says while the phone plays its own test tones", async () => {
    vi.useFakeTimers();
    const { capture, send } = fakeCapture();
    const test = createProcessingTest(48000);
    const io: SoundcheckIo = {
      sampleRate: 48000,
      playAndRecord: () => {
        send(["covered"]);
        return Promise.resolve(new Float32Array(test.signal.length));
      },
      listenUntil: () => Promise.resolve(new Float32Array(0)),
    };
    const pending = runPhoneCheck(capture, io, () => {});
    send([]);
    await vi.advanceTimersByTimeAsync(5000);
    const result = await pending;
    vi.useRealTimers();
    expect(result.items.find((i) => i.id === "covered")?.state).toBe("pass");
  });

  it("still reports a covered mic heard while listening to the room", async () => {
    vi.useFakeTimers();
    const { capture, send } = fakeCapture();
    const pending = runPhoneCheck(capture, null, () => {});
    send(["covered"]);
    await vi.advanceTimersByTimeAsync(5000);
    const result = await pending;
    vi.useRealTimers();
    expect(result.items.find((i) => i.id === "covered")?.state).toBe("fail");
  });
});
