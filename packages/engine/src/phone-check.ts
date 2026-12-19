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
}

/** One measured value behind the check, for "Show numbers". */
export interface PhoneCheckNumber {
  label: string;
  value: string;
}

export interface PhoneCheckResult {
  items: PhoneCheckItem[];
  /** True when every check passed. Unknown counts as passed only for the processing test, which cannot run on every phone. */
  passed: boolean;
  /** How much to lower confidence in everything measured with this phone, 0 to 0.5. */
  confidencePenalty: number;
  /** What the played test measured, so a volunteer (or Daniel, from a screenshot) can see why. Empty when it did not run. */
  numbers: PhoneCheckNumber[];
}

export function evaluatePhoneCheck(input: PhoneCheckInput): PhoneCheckResult {
  const issues = new Set(input.guardIssues);
  const test = input.processingTest;

  const mic: PhoneCheckItem = input.micWorking
    ? { id: "mic", label: "Microphone is working", state: "pass", detail: "" }
    : { id: "mic", label: "Microphone is not working", state: "fail", detail: "Etí hears nothing. Check the phone is not muted and nothing is blocking the microphone." };

  // The browser's report and the played test can disagree; either one finding processing is enough to warn.
  // The played test's own "covered" is left out of "clean" here: it hears the phone's own small speaker,
  // which is weak in the treble by itself, so it is not enough to say the mic is covered.
  const testClean = test !== null && test.heard && !test.gainRiding && !test.noiseSuppression && !test.bandLimited;
  let processing: PhoneCheckItem;
  if (test && test.heard && !test.clean && (test.gainRiding || test.noiseSuppression || test.bandLimited)) {
    const what = test.gainRiding ? "is evening out the volume" : test.noiseSuppression ? "is hiding steady sounds as noise" : "is cutting the high pitches";
    processing = { id: "processing", label: "Phone is still changing the sound", state: "fail", detail: `The phone ${what}, so Etí will be less sure. On the Android app this is fixed.` };
  } else if (input.captureProcessingOff === false) {
    processing = { id: "processing", label: "Phone is still changing the sound", state: "fail", detail: "The phone is still cleaning up the sound, so Etí will be less sure. On the Android app this is fixed." };
  } else if (input.captureProcessingOff === true || testClean) {
    processing = { id: "processing", label: "Phone noise cleaning is off", state: "pass", detail: "" };
  } else {
    processing = { id: "processing", label: "Not sure if the phone is changing the sound", state: "unknown", detail: "This browser does not say. Etí will treat the results with care." };
  }

  // Only the listen guard decides this. It needs the treble share, the 2 to 4 kHz share and the treble's
  // own level all to fall, which a hand or a pocket does and talking or a fan does not.
  const covered: PhoneCheckItem = issues.has("covered")
    ? { id: "covered", label: "Mic may be covered", state: "fail", detail: "The sound went dull, as if something is over the microphone. Check your finger or a case is not over it, and face the mic to the stage." }
    : { id: "covered", label: "Mic is not covered", state: "pass", detail: "" };

  // Holding the phone is normal and does not change what it hears. Only a knock or a rub does, and
  // that shows in the sound itself, so no motion sensor is used.
  const steady: PhoneCheckItem = issues.has("handling")
    ? { id: "steady", label: "The phone was knocked", state: "fail", detail: "A knock or a rub spoils a reading. Holding the phone in your hand is fine." }
    : { id: "steady", label: "No knocks on the phone", state: "pass", detail: "" };

  const items = [mic, processing, covered, steady];
  const failed = items.filter((i) => i.state === "fail");
  const confidencePenalty = Math.min(0.5, (processing.state === "fail" ? 0.3 : processing.state === "unknown" ? 0.1 : 0) + (covered.state === "fail" ? 0.2 : 0) + (steady.state === "fail" ? 0.1 : 0));
  const numbers: PhoneCheckNumber[] =
    test && test.heard
      ? [
          { label: "Loud and quiet steps apart", value: `${test.stepRangeDb.toFixed(1)} dB (12 is right)` },
          { label: "Steady tone faded by", value: `${test.steadyFadeDb.toFixed(1)} dB (0 is right)` },
          { label: "5 kHz below 1 kHz by", value: `${test.midLossDb.toFixed(1)} dB (phone speaker)` },
          { label: "10 kHz below 5 kHz by", value: `${test.highLossDb.toFixed(1)} dB` },
        ]
      : [];
  return { items, passed: failed.length === 0, confidencePenalty, numbers };
}
