import type { RoomSummary } from "@eti/engine";

/** What is kept about the room between visits. */
export interface RoomRecord {
  measuredAt: number;
  /** True when the volunteer chose to skip the sweep; the app learns during service instead. */
  skipped: boolean;
  summary: RoomSummary | null;
  /** A-weighted level of the room before the first tone, dBFS. Seeds the ambient floor. Missing in rooms saved before this. */
  silenceDbfs?: number | null;
  /** Speech transmission index measured at the seat by the speech test. Missing in rooms saved before the test, and null when it was not played. */
  speechClarity?: number | null;
}

export const ROOM_KEY = "room";

export function skippedRoom(now = Date.now()): RoomRecord {
  return { measuredAt: now, skipped: true, summary: null };
}

export function measuredRoom(summary: RoomSummary, now = Date.now(), silenceDbfs: number | null = null, speechClarity: number | null = null): RoomRecord {
  return { measuredAt: now, skipped: false, summary, silenceDbfs, speechClarity };
}

/** Plain words for the Home screen: "Room checked", "Room check skipped" or "No room check yet". */
export function roomStatus(record: RoomRecord | null): string {
  if (!record) return "No room check yet";
  if (record.skipped || !record.summary) return "Room check skipped";
  return record.summary.reliable ? "Room checked" : "Room checked, results uncertain";
}
