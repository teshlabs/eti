import { analyseProcessingTest, createProcessingTest, type ProcessingVerdict } from "@eti/dsp";
import { evaluatePhoneCheck, type GuardIssue, type PhoneCheckResult } from "@eti/engine";
import type { LiveCapture } from "./capture";
import type { SoundcheckIo } from "./soundcheck-flow";

/** How long to just listen before the played test, seconds. */
const LISTEN_SECONDS = 4;
/** A phone resting on a seat back moves less than this (m/s squared, spread of the acceleration). */
const MOVED_SPREAD = 0.8;

function watchMotion(): { stop(): boolean | null } {
  const samples: number[] = [];
  const handler = (event: DeviceMotionEvent): void => {
    const a = event.accelerationIncludingGravity;
    if (a && a.x !== null && a.y !== null && a.z !== null) samples.push(Math.hypot(a.x, a.y, a.z));
  };
  window.addEventListener("devicemotion", handler);
  return {
    stop() {
      window.removeEventListener("devicemotion", handler);
      // No sensor, or one that never reports, says nothing about whether it moved.
      if (samples.length < 10) return null;
      return Math.max(...samples) - Math.min(...samples) > MOVED_SPREAD;
    },
  };
}

export type PhoneCheckStep = "listening" | "playing" | "done";

/**
 * Listen for a few seconds, then play the known signal from the phone's speaker and listen to
 * that, then judge both. The played test needs the phone's own speaker, so it is skipped when
 * `io` is null (the volunteer is told, and the result says the processing is unknown).
 */
export async function runPhoneCheck(capture: LiveCapture, io: SoundcheckIo | null, onStep: (step: PhoneCheckStep) => void): Promise<PhoneCheckResult> {
  const issues = new Set<GuardIssue>();
  let loudest = Number.NEGATIVE_INFINITY;
  const stopFrames = capture.onFrame((frame) => {
    for (const issue of frame.guard.issues) issues.add(issue);
    loudest = Math.max(loudest, frame.guard.levelDbfs);
  });
  const motion = watchMotion();
  onStep("listening");
  await new Promise((resolve) => setTimeout(resolve, LISTEN_SECONDS * 1000));

  let verdict: ProcessingVerdict | null = null;
  if (io) {
    onStep("playing");
    const test = createProcessingTest(io.sampleRate);
    try {
      const recording = await io.playAndRecord(test.signal, 1.5, () => {});
      verdict = analyseProcessingTest(recording, test);
    } catch {
      verdict = null;
    }
  }
  stopFrames();
  const moved = motion.stop();
  onStep("done");
  return evaluatePhoneCheck({
    micWorking: loudest > -90,
    captureProcessingOff: capture.report.processingOff,
    processingTest: verdict,
    guardIssues: issues,
    moved,
  });
}
