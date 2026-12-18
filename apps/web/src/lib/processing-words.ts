import type { CaptureReport, Stage } from "./capture";

/**
 * The words for "Is the phone changing the sound?". They name the thing that actually reported:
 * the browser on the web, the phone itself in the Android app, so the app never talks as if it
 * were a web page.
 */

type Which = "echoCancellation" | "noiseSuppression" | "autoGainControl";
const NAMES: Record<Which, string> = {
  echoCancellation: "echo cancellation",
  noiseSuppression: "noise suppression",
  autoGainControl: "auto gain",
};
const ORDER: readonly Which[] = ["echoCancellation", "noiseSuppression", "autoGainControl"];

function list(items: string[]): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

function where(report: CaptureReport, stage: Stage): string[] {
  return ORDER.filter((w) => report[w] === stage).map((w) => NAMES[w]);
}

export function processingSentence(report: CaptureReport): string {
  const on = where(report, "on");
  const unknown = where(report, "unknown");
  const browser = report.basis === "browser";
  if (report.processingOff === true) {
    return browser ? "No. This browser applies no processing to the microphone." : "No. This phone adds no processing to Etí's microphone.";
  }
  if (report.processingOff === false) {
    return browser
      ? `Yes. This browser is applying ${list(on)}, so Etí will be less sure.`
      : `Yes. This phone kept ${list(on)} on after Etí asked it to stop, so Etí will be less sure.`;
  }
  if (browser) return "Not sure. This browser does not say what it applied.";
  if (report.basis === "android-rules") {
    return `Almost certainly not. Android requires the microphone Etí uses to keep noise suppression and auto gain off. This phone does not say about ${list(unknown)}.`;
  }
  if (report.basis === "phone") return `Not sure. This phone would not say whether it adds ${list(unknown)}.`;
  return "Not sure. This phone does not say whether it changes the sound.";
}

export function stageText(report: CaptureReport, which: Which): string {
  const stage = report[which];
  if (stage === "on") return "On";
  if (stage === "unknown") return "Not reported";
  if (report.basis === "android-rules") return "Off by Android's rules";
  return "Off";
}

export const STAGES: readonly { which: Which; label: string }[] = [
  { which: "echoCancellation", label: "Echo cancellation" },
  { which: "noiseSuppression", label: "Noise suppression" },
  { which: "autoGainControl", label: "Auto gain" },
];
