import { findOnsets, pitchContour, talkingDrumScore } from "@eti/dsp";
import { instrumentNode, pathTo, type InstrumentDetection, type InstrumentFrame } from "./instruments";

/**
 * The physics check: evidence a model cannot fake. A talking drum is the one church instrument whose
 * pitch glides after it is struck, because the player squeezes the cords while the skin rings. The
 * embedding heads hear "a hand drum"; this check listens for the glide itself.
 */

/** The longest look after each strike. Long enough for a squeeze, short enough to stay with one stroke. */
const AFTER_STRIKE_SECONDS = 0.35;
/** A talking drum's fundamental sits roughly between a low dundun and a high gangan. */
const LOW_HZ = 60;
const HIGH_HZ = 700;
/** Strikes looked at per window. Bounds the cost on a busy groove. */
const MAX_STRIKES = 6;

/**
 * 0 to 1: the strongest talking-drum glide after any strike in this window of audio. 0 when there is
 * no strike or no clear pitch after it. Pure, so the bench measurement and the live reader agree.
 */
export function talkingDrumGlide(samples: Float32Array, sampleRate: number): number {
  const strikes = findOnsets(samples, sampleRate).slice(0, MAX_STRIKES);
  const span = Math.round(AFTER_STRIKE_SECONDS * sampleRate);
  let best = 0;
  for (const t of strikes) {
    const start = Math.round(t * sampleRate);
    if (start + span / 2 > samples.length) continue;
    const contour = pitchContour(samples.subarray(start, Math.min(samples.length, start + span)), sampleRate, 0.04, 0.01, LOW_HZ, HIGH_HZ);
    best = Math.max(best, talkingDrumScore(contour));
  }
  return best;
}

export interface PhysicsEvidence {
  /** talkingDrumGlide for the window this frame was read from. */
  talkingDrum: number;
}

/** Families a talking drum can be heard inside: something drum-like must already be there. */
const STRUCK = new Set(["percussion", "drums"]);

/**
 * Adds "Talking drum" to a frame when the glide passes `cutoff` and the frame already hears
 * something struck. The glide alone is not enough: a sung slide glides too, but it is not struck.
 * A cutoff of null leaves the frame exactly as it was, so the check can be switched off.
 */
export function withPhysics(frame: InstrumentFrame, evidence: PhysicsEvidence, cutoff: number | null): InstrumentFrame {
  if (cutoff === null || evidence.talkingDrum < cutoff) return frame;
  if (frame.playing.some((d) => pathTo(d.id).some((n) => n.id === "talking-drum"))) return frame;
  const struck = frame.playing.some((d) => STRUCK.has(instrumentNode(d.id)?.family ?? ""));
  if (!struck) return frame;
  const node = instrumentNode("talking-drum");
  if (!node) return frame;
  const claim: InstrumentDetection = { id: "talking-drum", depth: node.depth, confidence: evidence.talkingDrum, levelDb: null, calibrated: false };
  // The new name is more specific than a bare "Percussion", so the bare family gives way to it.
  const above = new Set(pathTo("talking-drum").map((n) => n.id).filter((id) => id !== "talking-drum"));
  const playing = [...frame.playing.filter((d) => !above.has(d.id)), claim];
  playing.sort((a, b) => b.confidence - a.confidence);
  return { ...frame, playing };
}
