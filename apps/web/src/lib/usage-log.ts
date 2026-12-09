import type { ServiceReport } from "@eti/engine";
import { loadSetting, saveSetting, deleteSetting } from "./settings";
import { browserDownload, type ShareTargets } from "./report-share";

/**
 * An optional record of how Etí is getting on, so Daniel can tell whether it works in real
 * rooms. It is off until the volunteer turns it on, it keeps numbers only, and it stays on
 * the phone until the volunteer chooses to share it. Nothing here can hold a church name,
 * a note, a place, a sound or any free text: every field is picked by name below and anything
 * else is dropped, so adding a field means changing the list and the test on purpose.
 */

export const USAGE_ENABLED_KEY = "usageLogEnabled";
export const USAGE_LOG_KEY = "usageLog";
export const MAX_ENTRIES = 200;

export type CapturePath = "browser" | "app-raw" | "app-processed" | "app-unknown";

export interface UsageEntry {
  /** Midnight UTC of the day of the service, in milliseconds. A whole day, so it says nothing about the hour. */
  day: number;
  durationMinutes: number;
  /** Share of measured time inside the good range, 0 to 1, or null. */
  inRangeShare: number | null;
  rings: number;
  fixesTried: number;
  fixesHelped: number;
  fixesNoChange: number;
  fixesWorse: number;
  capture: CapturePath;
}

/** The only fields that may ever be stored or shared. Kept next to the type so the test can check them. */
export const USAGE_FIELDS: ReadonlyArray<keyof UsageEntry> = [
  "day",
  "durationMinutes",
  "inRangeShare",
  "rings",
  "fixesTried",
  "fixesHelped",
  "fixesNoChange",
  "fixesWorse",
  "capture",
];

const CAPTURE_PATHS: readonly CapturePath[] = ["browser", "app-raw", "app-processed", "app-unknown"];
const DAY_MS = 86_400_000;

export function capturePath(kind: "browser" | "native", processingOff: boolean | null): CapturePath {
  if (kind === "browser") return "browser";
  return processingOff === true ? "app-raw" : processingOff === false ? "app-processed" : "app-unknown";
}

export function buildUsageEntry(report: ServiceReport, capture: CapturePath): UsageEntry {
  const count = (result: ServiceReport["fixes"][number]["result"]): number => report.fixes.filter((f) => f.result === result).length;
  return {
    day: Math.floor(report.startedAt / DAY_MS) * DAY_MS,
    durationMinutes: Math.round(report.durationSeconds / 60),
    inRangeShare: report.inRangeShare === null ? null : Math.round(report.inRangeShare * 100) / 100,
    rings: report.rings.length,
    fixesTried: report.fixes.length,
    fixesHelped: count("Helped"),
    fixesNoChange: count("No change"),
    fixesWorse: count("Worse"),
    capture,
  };
}

const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const wholeCount = (v: unknown): number => (finite(v) && v >= 0 ? Math.min(Math.round(v), 100_000) : 0);

/** Rebuilds an entry from whatever was stored, keeping only the allowed fields. Null when it is not usable. */
export function sanitiseEntry(raw: unknown): UsageEntry | null {
  if (typeof raw !== "object" || raw === null) return null;
  const r = raw as Record<string, unknown>;
  if (!finite(r["day"]) || !CAPTURE_PATHS.includes(r["capture"] as CapturePath)) return null;
  const share = r["inRangeShare"];
  return {
    day: Math.floor(r["day"] / DAY_MS) * DAY_MS,
    durationMinutes: wholeCount(r["durationMinutes"]),
    inRangeShare: finite(share) ? Math.min(1, Math.max(0, share)) : null,
    rings: wholeCount(r["rings"]),
    fixesTried: wholeCount(r["fixesTried"]),
    fixesHelped: wholeCount(r["fixesHelped"]),
    fixesNoChange: wholeCount(r["fixesNoChange"]),
    fixesWorse: wholeCount(r["fixesWorse"]),
    capture: r["capture"] as CapturePath,
  };
}

export async function usageEnabled(db: IDBDatabase): Promise<boolean> {
  return (await loadSetting<unknown>(db, USAGE_ENABLED_KEY)) === true;
}

export async function setUsageEnabled(db: IDBDatabase, on: boolean): Promise<void> {
  await saveSetting(db, USAGE_ENABLED_KEY, on);
  // Turning it off also forgets what was kept: off should mean nothing is left behind.
  if (!on) await deleteSetting(db, USAGE_LOG_KEY);
}

export async function loadUsage(db: IDBDatabase): Promise<UsageEntry[]> {
  const raw = await loadSetting<unknown>(db, USAGE_LOG_KEY);
  if (!Array.isArray(raw)) return [];
  return raw.map(sanitiseEntry).filter((e): e is UsageEntry => e !== null);
}

export async function clearUsage(db: IDBDatabase): Promise<void> {
  await deleteSetting(db, USAGE_LOG_KEY);
}

/** Adds one service to the log if, and only if, the volunteer turned the log on. */
export async function recordUsage(db: IDBDatabase, report: ServiceReport, capture: CapturePath): Promise<boolean> {
  if (!(await usageEnabled(db))) return false;
  const entries = await loadUsage(db);
  entries.push(buildUsageEntry(report, capture));
  await saveSetting(db, USAGE_LOG_KEY, entries.slice(-MAX_ENTRIES));
  return true;
}

export function usageToText(entries: UsageEntry[]): string {
  return JSON.stringify({ kind: "eti-usage-numbers", entries }, null, 2);
}

export type UsageShareResult = "shared" | "copied" | "downloaded" | "cancelled";

export async function shareUsage(entries: UsageEntry[], t: Pick<ShareTargets, "navigator"> & { download?: ShareTargets["download"] }): Promise<UsageShareResult> {
  const text = usageToText(entries);
  if (t.navigator.share) {
    try {
      await t.navigator.share({ title: "Etí numbers", text });
      return "shared";
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return "cancelled";
    }
  }
  try {
    await t.navigator.clipboard?.writeText(text);
    if (t.navigator.clipboard) return "copied";
  } catch {
    // Fall through to the download.
  }
  (t.download ?? browserDownload)(new Blob([text], { type: "application/json" }), "eti-numbers.json");
  return "downloaded";
}
