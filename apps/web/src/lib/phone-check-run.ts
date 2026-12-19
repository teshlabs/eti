import { analyseProcessingTest, createProcessingTest, type ProcessingVerdict } from "@eti/dsp";
import { evaluatePhoneCheck, type GuardIssue, type PhoneCheckResult } from "@eti/engine";
import type { LiveCapture } from "./capture";
import type { SoundcheckIo } from "./soundcheck-flow";

/** How long to just listen before the played test, seconds. */
const LISTEN_SECONDS = 4;
export type PhoneCheckStep = "listening" | "playing" | "done";

/**
 * Listen for a few seconds, then play the known signal from the phone's speaker and listen to
 * that, then judge both. The played test needs the phone's own speaker, so it is skipped when
 * `io` is null (the volunteer is told, and the result says the processing is unknown).
 */
export async function runPhoneCheck(capture: LiveCapture, io: SoundcheckIo | null, onStep: (step: PhoneCheckStep) => void): Promise<PhoneCheckResult> {
  const issues = new Set<GuardIssue>();
  let loudest = Number.NEGATIVE_INFINITY;
  // The guard judges the room. While the phone plays its own test tones it hears a pure 1 kHz tone
  // and nothing above, which looks exactly like a covered mic, so only the listening part counts.
  let judging = true;
  const stopFrames = capture.onFrame((frame) => {
    if (judging) for (const issue of frame.guard.issues) issues.add(issue);
    loudest = Math.max(loudest, frame.guard.levelDbfs);
  });
  onStep("listening");
  await new Promise((resolve) => setTimeout(resolve, LISTEN_SECONDS * 1000));

  let verdict: ProcessingVerdict | null = null;
  if (io) {
    judging = false;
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
  onStep("done");
  return evaluatePhoneCheck({
    micWorking: loudest > -90,
    captureProcessingOff: capture.report.processingOff,
    processingTest: verdict,
    guardIssues: issues,
  });
}
