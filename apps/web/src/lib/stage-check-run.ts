import { judgeStageCheck, muteFall, type StageCheckResult } from "@eti/engine";
import type { LiveCapture } from "./capture";

/**
 * Runs the stage check (engine stage-check.ts) on the live microphone: 5 s of the band as it is, then
 * three prompts to pull the main all the way down for about 3 s, 12 s apart, then 8 s to read the last one.
 */
export const STAGE_CHECK_PROMPTS = [5, 17, 29] as const;
export const STAGE_CHECK_DOWN_SECONDS = 3;
export const STAGE_CHECK_SECONDS = 38;
/** The band must be this far over the empty room for the check to read anything. */
export const STAGE_CHECK_PLAYING_DB = 10;

export type StagePhase = { kind: "steady"; secondsLeft: number } | { kind: "down"; mute: number; secondsLeft: number } | { kind: "up"; mute: number; secondsLeft: number } | { kind: "reading" };

/** What to tell the volunteer at `t` seconds into the check. */
export function stagePhaseAt(t: number): StagePhase {
  if (t >= STAGE_CHECK_SECONDS) return { kind: "reading" };
  const first = STAGE_CHECK_PROMPTS[0];
  if (t < first) return { kind: "steady", secondsLeft: Math.ceil(first - t) };
  for (let i = STAGE_CHECK_PROMPTS.length - 1; i >= 0; i--) {
    const at = STAGE_CHECK_PROMPTS[i] as number;
    if (t < at) continue;
    if (t < at + STAGE_CHECK_DOWN_SECONDS) return { kind: "down", mute: i + 1, secondsLeft: Math.ceil(at + STAGE_CHECK_DOWN_SECONDS - t) };
    const next = STAGE_CHECK_PROMPTS[i + 1];
    return { kind: "up", mute: i + 1, secondsLeft: Math.ceil((next ?? STAGE_CHECK_SECONDS) - t) };
  }
  return { kind: "steady", secondsLeft: Math.ceil(first - t) };
}

/** Reads a finished check from its 100 ms levels. `emptyRoomDbfs` is the room before the band, when known. */
export function readStageCheck(levelsDb: readonly number[], emptyRoomDbfs: number | null): StageCheckResult & { playing: boolean } {
  const before = levelsDb.slice(0, Math.round(STAGE_CHECK_PROMPTS[0] * 10)).slice().sort((a, b) => a - b);
  const bandDb = before.length ? (before[Math.floor(before.length / 2)] as number) : -Infinity;
  const playing = emptyRoomDbfs === null ? bandDb > -70 : bandDb > emptyRoomDbfs + STAGE_CHECK_PLAYING_DB;
  if (!playing) return { fallsDb: [], paShare: NaN, verdict: "unclear", playing };
  const falls = STAGE_CHECK_PROMPTS.map((at) => muteFall(levelsDb, 0.1, at)).filter((f): f is number => f !== null);
  return { ...judgeStageCheck(falls), playing };
}

export function runStageCheck(capture: LiveCapture, onPhase: (phase: StagePhase) => void, emptyRoomDbfs: number | null): Promise<StageCheckResult & { playing: boolean }> {
  return new Promise((resolve) => {
    const levels: number[] = [];
    const stop = capture.onFrame((frame) => {
      levels.push(...frame.leqFramesDbfs);
      const t = levels.length / 10;
      onPhase(stagePhaseAt(t));
      if (t >= STAGE_CHECK_SECONDS) {
        stop();
        resolve(readStageCheck(levels, emptyRoomDbfs));
      }
    });
  });
}
