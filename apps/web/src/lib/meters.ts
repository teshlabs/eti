import { ZONES, type ZoneReading } from "./tone";

/**
 * The arithmetic behind the Live panels, kept apart from the drawing so each is tested on its own.
 * Every value here is a share of a panel's width or height, 0 to 1.
 */

/** The level meter runs from a quiet room to well past the danger line, in dB(A). */
export const METER_LOW_DB = 40;
export const METER_HIGH_DB = 110;
/** The same lines as the loudness words: 85 dB(A) is where hearing risk starts, 95 is too loud. */
export const LOUD_AT_DB = 85;
export const TOO_LOUD_AT_DB = 95;
/** Uncalibrated, the meter shows the phone's own level against its full scale, from -80 dBFS. */
const DBFS_FLOOR = -80;

const clamp01 = (x: number): number => (Number.isFinite(x) ? Math.min(1, Math.max(0, x)) : 0);

export function dbToFill(db: number): number {
  return clamp01((db - METER_LOW_DB) / (METER_HIGH_DB - METER_LOW_DB));
}

/** How far the meter is lit. Calibrated it reads dB(A); without calibration, the phone's own level. */
export function levelFill(splA: number | null, aDbfs: number | null): number {
  if (splA !== null) return dbToFill(splA);
  if (aDbfs === null) return 0;
  return clamp01((aDbfs - DBFS_FLOOR) / -DBFS_FLOOR);
}

export type SafetyZone = "safe" | "loud" | "danger";

export function safetyZone(splA: number): SafetyZone {
  if (splA >= TOO_LOUD_AT_DB) return "danger";
  if (splA >= LOUD_AT_DB) return "loud";
  return "safe";
}

/**
 * A peak hold that falls back slowly, like a hardware meter: a new high is held, then it sinks by
 * `fallPerSecond` of the meter's width until the level catches it.
 */
export function nextPeak(peak: number, fill: number, seconds: number, fallPerSecond = 0.25): number {
  if (fill >= peak) return fill;
  return Math.max(fill, peak - fallPerSecond * Math.max(0, seconds));
}

/** Where a pitch sits on the feedback panel's axis: 100 Hz to 10 kHz on a log scale, where mics ring. */
export const FEEDBACK_LOW_HZ = 100;
export const FEEDBACK_HIGH_HZ = 10000;
export function freqPosition(hz: number): number {
  if (!(hz > 0)) return 0;
  return clamp01(Math.log(hz / FEEDBACK_LOW_HZ) / Math.log(FEEDBACK_HIGH_HZ / FEEDBACK_LOW_HZ));
}

export interface ToneBar {
  name: ZoneReading["name"];
  /** -1 to 1: share of half the graph's height, up for too much, down for too little. */
  reach: number;
  off: boolean;
}

/** The graph shows 12 dB either side of the target; anything further is drawn at the edge. */
export const TONE_RANGE_DB = 12;

export function toneBars(zones: readonly ZoneReading[]): ToneBar[] {
  return zones.map((z) => ({ name: z.name, reach: Math.max(-1, Math.min(1, z.deviationDb / TONE_RANGE_DB)), off: z.status !== "good" }));
}

/**
 * One word for the tone, from the zone furthest from its target: the same words Setup and the
 * evidence use ("Muddy", "Harsh"). Within tolerance everywhere, it is balanced.
 */
export function toneWord(zones: readonly ZoneReading[]): string {
  const off = zones.filter((z) => z.status !== "good");
  if (off.length === 0) return "Balanced";
  const worst = off.reduce((a, b) => (Math.abs(b.deviationDb) > Math.abs(a.deviationDb) ? b : a));
  const def = ZONES.find((d) => d.name === worst.name);
  if (!def) return "Off target";
  // The long forms carry a second clause for the evidence sheet; the panel takes the first words.
  return (worst.status === "high" ? def.tooMuch : def.tooLittle).split(",")[0]!;
}
