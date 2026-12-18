import { committed, done } from "./db";

/**
 * Turns the phone's own level (dB relative to full scale) into dB SPL, the number a
 * sound meter shows. Every phone microphone and gain stage is different, so each phone
 * is calibrated once against a reference app: play steady pink noise, read the
 * reference, type it in. The difference is the offset kept for that phone.
 */

export interface CalibrationRecord {
  /** Add this to a dBFS reading to get dB SPL. */
  offsetDb: number;
  /** What the reference app showed, dB(A). */
  referenceDb: number;
  /** What this phone measured at the same moment, dBFS(A). */
  measuredDbfs: number;
  reference: string;
  /** Timestamp in milliseconds. */
  createdAt: number;
}

export const REFERENCE_APP = "Decibel X";

/** A phone's full scale is somewhere between 90 and 130 dB SPL; outside this is a typing slip or a broken measurement. */
export const MIN_OFFSET_DB = 70;
export const MAX_OFFSET_DB = 150;

export interface SteadyLevel {
  /** Energy average of the samples, dBFS. */
  meanDb: number;
  /** Highest minus lowest sample, dB. */
  spreadDb: number;
  ok: boolean;
  reason: "steady" | "too-few" | "too-quiet" | "not-steady";
}

/**
 * Average a run of level readings and decide whether they were steady enough to
 * calibrate against. A reference app and this phone only agree about a steady sound;
 * a changing one gives each a different average.
 */
export function measureSteadyLevel(readings: number[], options = { minCount: 80, minDb: -70, maxSpreadDb: 1.5 }): SteadyLevel {
  const finite = readings.filter((v) => Number.isFinite(v));
  if (finite.length < options.minCount) return { meanDb: Number.NEGATIVE_INFINITY, spreadDb: 0, ok: false, reason: "too-few" };
  const meanPower = finite.reduce((sum, db) => sum + Math.pow(10, db / 10), 0) / finite.length;
  const meanDb = 10 * Math.log10(meanPower);
  const spreadDb = Math.max(...finite) - Math.min(...finite);
  if (meanDb < options.minDb) return { meanDb, spreadDb, ok: false, reason: "too-quiet" };
  if (spreadDb > options.maxSpreadDb) return { meanDb, spreadDb, ok: false, reason: "not-steady" };
  return { meanDb, spreadDb, ok: true, reason: "steady" };
}

export type ReadingProblem = "not-a-number" | "out-of-range" | null;

/** Check what was typed into the reference field. Accepts a comma as the decimal mark. */
export function parseReference(text: string): { value: number | null; problem: ReadingProblem } {
  const cleaned = text.trim().replace(",", ".");
  if (!/^\d+(\.\d+)?$/.test(cleaned)) return { value: null, problem: "not-a-number" };
  const value = Number(cleaned);
  if (value < 30 || value > 140) return { value, problem: "out-of-range" };
  return { value, problem: null };
}

export function computeOffset(referenceDb: number, measuredDbfs: number): number {
  return referenceDb - measuredDbfs;
}

export function offsetPlausible(offsetDb: number): boolean {
  return offsetDb >= MIN_OFFSET_DB && offsetDb <= MAX_OFFSET_DB;
}

/** dB SPL from dBFS, or null when there is no sound to convert. */
export function toSpl(dbfs: number, offsetDb: number | null): number | null {
  if (offsetDb === null || !Number.isFinite(dbfs)) return null;
  return dbfs + offsetDb;
}

const KEY = "calibration";

export async function loadCalibration(db: IDBDatabase): Promise<CalibrationRecord | null> {
  const row = await done(db.transaction("settings").objectStore("settings").get(KEY) as IDBRequest<{ key: string; value: CalibrationRecord } | undefined>);
  return row?.value ?? null;
}

export async function saveCalibration(db: IDBDatabase, record: CalibrationRecord): Promise<void> {
  const tx = db.transaction("settings", "readwrite");
  tx.objectStore("settings").put({ key: KEY, value: record });
  await committed(tx);
}

export async function clearCalibration(db: IDBDatabase): Promise<void> {
  const tx = db.transaction("settings", "readwrite");
  tx.objectStore("settings").delete(KEY);
  await committed(tx);
}

export type MeasurePhase = "settle" | "measure" | "done";

/**
 * Says where a calibration run is from each reading's time. Times count from the first reading
 * seen, because in the Android app the capture may be borrowed from a service whose clock started
 * long before calibration did; counted from zero, the settle and measure windows would be skipped.
 */
export function measureWindow(settleSeconds: number, measureSeconds: number): (timeSeconds: number) => MeasurePhase {
  let first: number | null = null;
  return (timeSeconds) => {
    first ??= timeSeconds;
    const seconds = timeSeconds - first;
    if (seconds < settleSeconds) return "settle";
    if (seconds < settleSeconds + measureSeconds) return "measure";
    return "done";
  };
}
