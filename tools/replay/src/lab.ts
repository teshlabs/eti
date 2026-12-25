import RING_MODEL from "../../../packages/dsp/src/feedback/ring-model.json";
import {
  createAnalysisPipeline,
  createDecider,
  createProgramGate,
  createSituationBuilder,
  type DecisionState,
} from "@eti/engine";
import { getProfile } from "@eti/mixers";
import type { Moment } from "@eti/ml";

/**
 * The replay lab: a recorded service goes through the same chain the phone runs (analysis, program
 * gate, situation, decision) as fast as the computer allows, and what Etí would have said comes out
 * as a timeline. Two timelines, from two versions of the engine, can then be compared, and the
 * suggestions a volunteer marked "That's wrong" can be checked against the new version.
 *
 * Moments come from a labels file when there is one (the labelling screen writes them); without one
 * every reading has no moment, which is what the phone does before recognition has decided. The
 * scripted volunteer never taps "I did it", so every suggestion stays on screen as it would for a
 * volunteer who is busy: the timeline is what Etí asks for, not what the room did in answer.
 */

export interface MomentSpan {
  from: number;
  to: number;
  moment: Moment;
}

export interface LabOptions {
  /** Calibration offset in dB, from the phone that recorded it. */
  offsetDb: number;
  moments?: readonly MomentSpan[] | undefined;
  /** Mixer profile id. Default behringer-xr18, Daniel's mixer. */
  profileId?: string;
  /** Channel roles in order, as in the volunteer's Setup. */
  roles?: readonly string[];
}

export interface Timeline {
  kind: "eti-replay-timeline";
  /** Free text the caller supplies, such as a git commit, so a saved timeline says what made it. */
  version: string;
  audioSeconds: number;
  /** Each new suggestion, the first time it shows. */
  advice: Array<{ t: number; problemId: string; instruction: string }>;
  /** Each time the feedback detector moved into ringing, with the loudest tone. */
  rings: Array<{ t: number; hz: number | null }>;
}

const FRAME_SECONDS = 0.1;
const DEFAULT_ROLES = ["main-voice", "backing", "keys", "snare", "bass", "electric-guitar"];

function doseFraction(splA: number, seconds: number): number {
  return seconds / (8 * 3600 * Math.pow(2, -(splA - 85) / 3));
}

export function momentAt(spans: readonly MomentSpan[] | undefined, t: number): Moment | null {
  return spans?.find((s) => t >= s.from && t < s.to)?.moment ?? null;
}

export function replayTimeline(samples: Float32Array, sampleRate: number, options: LabOptions, version = "unknown"): Timeline {
  const pipeline = createAnalysisPipeline({ sampleRate, ringModel: RING_MODEL });
  const builder = createSituationBuilder();
  const decider = createDecider();
  const gate = createProgramGate();
  const profile = getProfile(options.profileId ?? "behringer-xr18");
  if (!profile) throw new Error(`No mixer profile ${options.profileId ?? "behringer-xr18"}`);
  const channels = (options.roles ?? DEFAULT_ROLES).map((role, i) => ({ n: i + 1, role, name: role }));
  const step = Math.max(1, Math.round(sampleRate * FRAME_SECONDS));
  const advice: Timeline["advice"] = [];
  const rings: Timeline["rings"] = [];
  const shown = new Set<string>();
  let dose = 0;
  let wasRinging = false;
  for (let start = 0; start + step <= samples.length; start += step) {
    pipeline.push(samples.subarray(start, start + step));
    const frame = pipeline.frame();
    const now = frame.timeSeconds;
    const spl = frame.level.aSlowDbfs + options.offsetDb;
    if (Number.isFinite(spl) && spl > 0) dose += doseFraction(spl, FRAME_SECONDS);
    const moment = momentAt(options.moments, now);
    const ringing = frame.feedback.status === "ringing";
    if (ringing && !wasRinging) rings.push({ t: round(now), hz: frame.feedback.tones[0]?.frequency ? Math.round(frame.feedback.tones[0].frequency) : null });
    wasRinging = ringing;
    const gateState = gate.update({ timeSeconds: now, leqFramesDbfs: frame.leqFramesDbfs, excluded: frame.guard.issues.includes("clipping") || frame.guard.issues.includes("handling"), moment, momentConfirmed: moment !== null, instruments: null });
    if (Math.floor(now) === Math.floor(now - FRAME_SECONDS)) continue;
    // One reading a second, as the app takes them.
    const situation = builder.update({ frame, moment, instruments: null, programPresent: gateState.programPresent, speechModulation: null, offsetDb: options.offsetDb, doseFraction: dose, room: null, mixerKind: profile.kind, gearGeq: true });
    const decision: DecisionState = decider.update({ timeSeconds: now, situation, context: { profile, channels, gear: { geq: true, subAux: true, comp: false }, stageMonitors: 2, moment }, confidence: frame.guard.confidence, momentConfirmed: moment !== null });
    const front = decision.cards.find((c) => c.state === "todo");
    if (front) {
      const key = `${front.problemId}|${front.advice.instruction}`;
      if (!shown.has(key)) {
        shown.add(key);
        advice.push({ t: round(now), problemId: front.problemId, instruction: front.advice.instruction });
      }
    }
  }
  return { kind: "eti-replay-timeline", version, audioSeconds: round(samples.length / sampleRate), advice, rings };
}

const round = (t: number): number => Math.round(t * 10) / 10;

export interface Comparison {
  /** Suggestions both versions gave within the window of each other. */
  same: Array<{ problemId: string; tOld: number; tNew: number }>;
  /** Only the old version said these. */
  gone: Array<{ t: number; problemId: string; instruction: string }>;
  /** Only the new version says these. */
  added: Array<{ t: number; problemId: string; instruction: string }>;
  ringsOld: number;
  ringsNew: number;
}

/** Matches suggestions by problem, each one at most once, nearest in time first, within `windowSeconds`. */
export function compareTimelines(older: Timeline, newer: Timeline, windowSeconds = 30): Comparison {
  const used = new Set<number>();
  const same: Comparison["same"] = [];
  const gone: Comparison["gone"] = [];
  for (const a of older.advice) {
    let best = -1;
    let bestGap = Infinity;
    newer.advice.forEach((b, i) => {
      if (used.has(i) || b.problemId !== a.problemId) return;
      const gap = Math.abs(b.t - a.t);
      if (gap <= windowSeconds && gap < bestGap) {
        best = i;
        bestGap = gap;
      }
    });
    if (best >= 0) {
      used.add(best);
      same.push({ problemId: a.problemId, tOld: a.t, tNew: newer.advice[best]!.t });
    } else gone.push(a);
  }
  const added = newer.advice.filter((_, i) => !used.has(i));
  return { same, gone, added, ringsOld: older.rings.length, ringsNew: newer.rings.length };
}

/** A "That's wrong" entry as the app exports it; only the fields the lab reads. */
export interface WrongMark {
  serviceSeconds: number;
  problemId: string;
  reason: string;
}

/** For each suggestion a volunteer called wrong, whether this version still gives it near the same time. */
export function checkWrong(timeline: Timeline, marks: readonly WrongMark[], windowSeconds = 60): Array<WrongMark & { stillSaid: boolean }> {
  return marks.map((m) => ({ ...m, stillSaid: timeline.advice.some((a) => a.problemId === m.problemId && Math.abs(a.t - m.serviceSeconds) <= windowSeconds) }));
}

export function formatClock(t: number): string {
  const m = Math.floor(t / 60);
  const s = Math.floor(t % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function formatComparison(c: Comparison, wrongOld?: ReturnType<typeof checkWrong>, wrongNew?: ReturnType<typeof checkWrong>): string {
  const lines = [`Same in both: ${c.same.length}. Only the old version: ${c.gone.length}. Only the new version: ${c.added.length}. Rings: ${c.ringsOld} then ${c.ringsNew}.`];
  if (c.gone.length) lines.push("No longer said:", ...c.gone.map((a) => `  ${formatClock(a.t)}  ${a.problemId}: ${a.instruction}`));
  if (c.added.length) lines.push("Newly said:", ...c.added.map((a) => `  ${formatClock(a.t)}  ${a.problemId}: ${a.instruction}`));
  if (wrongNew && wrongNew.length) {
    const fixed = wrongNew.filter((w, i) => !w.stillSaid && (wrongOld?.[i]?.stillSaid ?? true)).length;
    lines.push(`Marked wrong by the volunteer: ${wrongNew.length}. The new version no longer says ${fixed} of them.`);
    for (const w of wrongNew) lines.push(`  ${formatClock(w.serviceSeconds)}  ${w.problemId} (${w.reason}): ${w.stillSaid ? "still said" : "not said now"}`);
  }
  return lines.join("\n");
}
