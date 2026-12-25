import SplitterWorker from "../splitter-worker.ts?worker";
import type { SplitterInit, SplitterReply } from "../splitter-worker";
import { judgeBuiltIn, SPLIT_PARTS, type BalanceReading, type PartLevels } from "@eti/engine";
import { PLAYING_FLOOR_DB, roomDb, SPLITTER_MOMENTS, type Moment, type SplitterMoment, type SplitterReading } from "@eti/ml";
import type { LiveCapture } from "./capture";

/**
 * The light splitter on the phone: how loud each part is in the room, every two seconds, and from that
 * balance with nothing taught (packages/engine/src/builtin-balance.ts).
 *
 * Off unless `eti.splitter` is "on" in storage. It stays off for testers until each part's calls pass the
 * plan's bar (right at least 85% of the time on songs, halls and phones it never trained on); the switch
 * lets it be checked on a real phone before then, by self-update, with no new build. If the model file is
 * missing or anything fails, nothing else in Etí changes.
 */
export function splitterSwitchOn(storage: Pick<Storage, "getItem"> | null): boolean {
  try {
    return storage?.getItem("eti.splitter") === "on";
  } catch {
    return false;
  }
}

/** Readings kept for judging: three, six seconds of sound, so a call rests on a steady level. */
export const STEADY_READINGS = 3;
/** A part's level that moves more than this across the kept readings is too unsteady to call on. */
export const STEADY_SPREAD_DB = 6;

/**
 * Part levels for built-in balance from the last few readings. A part plays when it sits within the
 * playing floor of the whole room in every kept reading; its level is the middle reading's, and its
 * confidence falls from 1 as its level moves, reaching 0 at STEADY_SPREAD_DB. This is the plan's "clearly
 * present and steady for several seconds", in numbers.
 */
export function partLevelsFrom(readings: readonly SplitterReading[]): PartLevels {
  const recent = readings.slice(-STEADY_READINGS);
  const levels: PartLevels = {};
  if (recent.length < STEADY_READINGS) return levels;
  const rooms = recent.map(roomDb);
  for (const part of SPLIT_PARTS) {
    // Each reading has its own scale, so a part is followed by its place under the whole room.
    const under = recent.map((r, i) => r.levelsDb[part] - (rooms[i] as number));
    const sorted = under.slice().sort((a, b) => a - b);
    const spread = (sorted[sorted.length - 1] as number) - (sorted[0] as number);
    levels[part] = {
      db: sorted[Math.floor(sorted.length / 2)] as number,
      playing: under.every((u) => u > PLAYING_FLOOR_DB),
      confidence: Math.max(0, 1 - spread / STEADY_SPREAD_DB),
    };
  }
  return levels;
}

/** The moment the splitter hears, when it is sure of one (at least 0.6 across the kept readings), else null. */
export const MOMENT_SURE = 0.6;
export function momentFrom(readings: readonly SplitterReading[]): Moment | null {
  const recent = readings.slice(-STEADY_READINGS);
  if (recent.length === 0) return null;
  let best: SplitterMoment | null = null;
  let bestP = 0;
  for (const m of SPLITTER_MOMENTS) {
    const p = recent.reduce((s, r) => s + r.moment[m], 0) / recent.length;
    if (p > bestP) {
      best = m;
      bestP = p;
    }
  }
  return best !== null && bestP >= MOMENT_SURE ? best : null;
}

/** Built-in balance from the kept readings, or null when there is nothing to judge yet. */
export function builtInBalance(readings: readonly SplitterReading[], moment: Moment | null = momentFrom(readings)): BalanceReading | null {
  const levels = partLevelsFrom(readings);
  return Object.keys(levels).length ? judgeBuiltIn(levels, moment) : null;
}

export interface Splitter {
  onReading(listener: (reading: SplitterReading, inferMs: number) => void): () => void;
  /** The readings kept for judging, oldest first. */
  readings(): readonly SplitterReading[];
  failed(): string | null;
  stop(): void;
}

export async function startSplitter(capture: LiveCapture, modelUrl = "/models/splitter.onnx"): Promise<Splitter> {
  const channel = new MessageChannel();
  const stopTap = await capture.tap(channel.port1);
  const worker = new SplitterWorker();
  const listeners = new Set<(reading: SplitterReading, inferMs: number) => void>();
  const kept: SplitterReading[] = [];
  let why: string | null = null;
  worker.onmessage = (event: MessageEvent<SplitterReply>) => {
    const reply = event.data;
    if (reply.type === "failed") why = reply.message;
    else if (reply.type === "reading") {
      kept.push(reply.reading);
      if (kept.length > STEADY_READINGS) kept.shift();
      for (const l of listeners) l(reply.reading, reply.inferMs);
    }
  };
  worker.onerror = () => {
    why = "The splitter stopped unexpectedly.";
  };
  const init: SplitterInit = { type: "init", inputRate: capture.sampleRate, audio: channel.port2, modelUrl };
  worker.postMessage(init, [channel.port2]);
  return {
    onReading: (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    readings: () => kept,
    failed: () => why,
    stop() {
      listeners.clear();
      stopTap();
      worker.terminate();
    },
  };
}
