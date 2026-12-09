import type { ProcessingVerdict } from "@eti/dsp";
import type { GuardIssue } from "./guard";

/**
 * The soundcheck's phone check. Bad placement or leftover phone processing means bad
 * advice, so this gates everything after it. The result is a list of plain checks, a
 * pass or a fail with the fix in words, and a confidence penalty the rest of the engine
 * applies if the volunteer carries on regardless.
 */

export type CheckState = "pass" | "fail" | "unknown";

export interface PhoneCheckItem {
  id: "mic" | "processing" | "covered" | "steady";
  label: string;
  state: CheckState;
  /** What to do, or what was found, in one plain sentence. Empty when all is well. */
  detail: string;
}

export interface PhoneCheckInput {
  /** True once the microphone has delivered sound above digital silence. */
  micWorking: boolean;
  /** What the browser says about its own processing: true when all stages are off, null when it does not say. */
  captureProcessingOff: boolean | null;
  /** Result of playing the known signal, or null if that test was not run. */
  processingTest: ProcessingVerdict | null;
  /** Guard issues seen during the check. */
  guardIssues: ReadonlySet<GuardIssue> | readonly GuardIssue[];
  /** True if the phone's motion sensor saw it being moved. Null when there is no sensor. */
  moved: boolean | null;
}

export interface PhoneCheckResult {
  items: PhoneCheckItem[];
  /** True when every check passed. Unknown counts as passed only for the processing test, which cannot run on every phone. */
  passed: boolean;
  /** How much to lower confidence in everything measured with this phone, 0 to 0.5. */
  confidencePenalty: number;
}

export function evaluatePhoneCheck(input: PhoneCheckInput): PhoneCheckResult {
  const issues = new Set(input.guardIssues);
  const test = input.processingTest;

  const mic: PhoneCheckItem = input.micWorking
    ? { id: "mic", label: "Microphone is working", state: "pass", detail: "" }
    : { id: "mic", label: "Microphone is not working", state: "fail", detail: "Etí hears nothing. Check the phone is not muted and nothing is blocking the microphone." };

  // The browser's report and the played test can disagree; either one finding processing is enough to warn.
  let processing: PhoneCheckItem;
  if (test && test.heard && !test.clean && (test.gainRiding || test.noiseSuppression || test.bandLimited)) {
    const what = test.gainRiding ? "is evening out the volume" : test.noiseSuppression ? "is hiding steady sounds as noise" : "is cutting the high pitches";
    processing = { id: "processing", label: "Phone is still changing the sound", state: "fail", detail: `The phone ${what}, so Etí will be less sure. On the Android app this is fixed.` };
  } else if (input.captureProcessingOff === false) {
    processing = { id: "processing", label: "Phone is still changing the sound", state: "fail", detail: "The phone is still cleaning up the sound, so Etí will be less sure. On the Android app this is fixed." };
  } else if (input.captureProcessingOff === true || (test && test.heard && test.clean)) {
    processing = { id: "processing", label: "Phone noise cleaning is off", state: "pass", detail: "" };
  } else {
    processing = { id: "processing", label: "Not sure if the phone is changing the sound", state: "unknown", detail: "This browser does not say. Etí will treat the results with care." };
  }

  const covered: PhoneCheckItem =
    issues.has("covered") || test?.covered === true
      ? { id: "covered", label: "Mic may be covered", state: "fail", detail: "Something may be covering the microphone. Take the phone out of a pocket or from under your hand, and face the mic to the stage." }
      : { id: "covered", label: "Mic is not covered", state: "pass", detail: "" };

  const steady: PhoneCheckItem =
    issues.has("handling") || input.moved === true
      ? { id: "steady", label: "Phone is being moved", state: "fail", detail: "The phone is being moved or touched. Hold it still or rest it on a seat back." }
      : { id: "steady", label: "Phone is steady", state: "pass", detail: "" };

  const items = [mic, processing, covered, steady];
  const failed = items.filter((i) => i.state === "fail");
  const confidencePenalty = Math.min(0.5, (processing.state === "fail" ? 0.3 : processing.state === "unknown" ? 0.1 : 0) + (covered.state === "fail" ? 0.2 : 0) + (steady.state === "fail" ? 0.1 : 0));
  return { items, passed: failed.length === 0, confidencePenalty };
}
