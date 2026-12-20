import type { AnalysisFrame } from "@eti/engine";
import { toSpl } from "./calibration";

/** Plain-word helpers for the Live screen. Kept apart from the component so they can be tested. */

export function listeningLabel(seconds: number): string {
  if (!(seconds >= 60)) return "Listening";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `Listening · ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  return `Listening · ${hours} h ${minutes % 60} min`;
}

export type ConfidenceWord = "High" | "Medium" | "Low";

export function confidenceWord(confidence: number): ConfidenceWord {
  if (confidence >= 0.8) return "High";
  if (confidence >= 0.5) return "Medium";
  return "Low";
}

const ISSUE_TEXT: Record<AnalysisFrame["guard"]["issues"][number], string> = {
  clipping: "The sound is overloading the phone's microphone, so levels may read low. Move the phone back from the speaker.",
  silent: "Etí hears almost nothing. Check the phone is not muted or blocked.",
  handling: "Something knocked or rubbed the phone. Holding it in your hand is fine.",
  covered: "Something may be covering the microphone. Clear it.",
};

/** The most important thing wrong with the listening, or null when all is well. */
export function guardNote(guard: AnalysisFrame["guard"]): string | null {
  const first = guard.issues[0];
  return first === undefined ? null : ISSUE_TEXT[first];
}

export type LoudnessWord = "Quiet" | "Comfortable" | "Loud" | "Too loud";

/**
 * Words for the room level in dB(A). Cut-offs follow common hearing-safety practice
 * (85 dB(A) is the usual 8-hour limit); what is right for a given moment of the
 * service comes in Phase 3, so these say nothing about too quiet for speaking.
 */
export function loudnessWord(splA: number): LoudnessWord {
  if (splA < 50) return "Quiet";
  if (splA < 85) return "Comfortable";
  if (splA < 95) return "Loud";
  return "Too loud";
}

const DOSE_REFERENCE_DB = 85;
const DOSE_EXCHANGE_DB = 3;
const DOSE_REFERENCE_SECONDS = 8 * 3600;

/**
 * Share of the daily hearing limit used by `seconds` at a steady `splA`, as a fraction
 * (1 is the whole limit). 85 dB(A) for 8 hours is 1, and every 3 dB louder halves the time.
 */
export function doseFraction(splA: number, seconds: number): number {
  if (!Number.isFinite(splA) || !(seconds > 0)) return 0;
  const allowed = DOSE_REFERENCE_SECONDS * Math.pow(2, -(splA - DOSE_REFERENCE_DB) / DOSE_EXCHANGE_DB);
  return seconds / allowed;
}

export type EarsWord = "Safe" | "Getting close" | "Over the limit";

export function earsWord(dose: number): EarsWord {
  if (dose < 0.7) return "Safe";
  if (dose < 1) return "Getting close";
  return "Over the limit";
}

export function earsNote(dose: number): string {
  return `${Math.round(dose * 100)}% of today's limit`;
}

export interface FeedbackView {
  word: string;
  /** 0 to 1, how much of the bar to fill. */
  fill: number;
  needsAction: boolean;
}

function hz(frequency: number): string {
  return frequency >= 1000 ? `${(frequency / 1000).toFixed(1).replace(/\.0$/, "")} kHz` : `${Math.round(frequency)} Hz`;
}

/** What the Feedback card says. Which mic is not known until the mixer is set up, so it names the pitch. */
export function feedbackView(report: AnalysisFrame["feedback"]): FeedbackView {
  const top = report.tones[0];
  if (report.status === "ringing" && top) return { word: `Ringing at ${hz(top.frequency)}`, fill: 1, needsAction: true };
  if (report.status === "watching" && top) return { word: `Watch: ${hz(top.frequency)}`, fill: 0.4, needsAction: false };
  return { word: "Clear", fill: 0, needsAction: false };
}

export interface RoomLevel {
  /** dB(A) SPL, or null when this phone is not calibrated or there is no sound. */
  splA: number | null;
}

export function roomLevel(frame: AnalysisFrame, offsetDb: number | null): RoomLevel {
  return { splA: toSpl(frame.level.aSlowDbfs, offsetDb) };
}
