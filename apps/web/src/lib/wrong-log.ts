import { loadSetting, saveSetting, deleteSetting } from "./settings";
import { browserDownload, type ShareTargets } from "./report-share";

/**
 * "That's wrong": when a volunteer says a suggestion was wrong, Etí keeps which one and why, so the
 * advice can be checked against real rooms and the replay lab can show whether a new engine still
 * gives it. Pressing the button is the volunteer choosing to keep it. Only Etí's own words, a reason
 * picked from a fixed list and the moment are kept: no sound, no typing, no church name, no place.
 * Every field is picked by name below, so adding one means changing the list and the test on purpose.
 */

export const WRONG_LOG_KEY = "wrongLog";
export const MAX_WRONG = 300;

export type WrongReason = "not-heard" | "wrong-instrument" | "wrong-control" | "cannot" | "fine-here";

/** The reasons, in the order the sheet shows them, with the words the volunteer reads. */
export const WRONG_REASONS: ReadonlyArray<{ id: WrongReason; label: string }> = [
  { id: "not-heard", label: "I don't hear that" },
  { id: "wrong-instrument", label: "That's a different instrument" },
  { id: "wrong-control", label: "Wrong channel or control" },
  { id: "cannot", label: "My mixer can't do that" },
  { id: "fine-here", label: "It's fine for this moment" },
];

export interface WrongEntry {
  /** Milliseconds since 1970, to the minute, so it can be matched to a recording of the same service. */
  at: number;
  /** Seconds into the service, as the engine counts them. */
  serviceSeconds: number;
  problemId: string;
  /** Etí's own instruction, as shown. */
  advice: string;
  reason: WrongReason;
  /** The moment Etí thought it was, or null. */
  moment: string | null;
  /** Which mixer profile the advice was written for. */
  profileId: string | null;
}

export const WRONG_FIELDS: ReadonlyArray<keyof WrongEntry> = ["at", "serviceSeconds", "problemId", "advice", "reason", "moment", "profileId"];

const REASONS = WRONG_REASONS.map((r) => r.id);
const MINUTE_MS = 60_000;
const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
// Ids and moment names are short machine words; anything else is not something Etí wrote.
const word = (v: unknown, max: number): string | null => (typeof v === "string" && v.length > 0 && v.length <= max && /^[a-z0-9:_.-]+$/i.test(v) ? v : null);

export function buildWrongEntry(input: { nowMs: number; serviceSeconds: number; problemId: string; advice: string; reason: WrongReason; moment: string | null; profileId: string | null }): WrongEntry {
  return {
    at: Math.floor(input.nowMs / MINUTE_MS) * MINUTE_MS,
    serviceSeconds: Math.max(0, Math.round(input.serviceSeconds)),
    problemId: input.problemId,
    advice: input.advice.slice(0, 200),
    reason: input.reason,
    moment: input.moment,
    profileId: input.profileId,
  };
}

/** Rebuilds an entry from whatever was stored, keeping only the allowed fields. Null when it is not usable. */
export function sanitiseWrong(raw: unknown): WrongEntry | null {
  if (typeof raw !== "object" || raw === null) return null;
  const r = raw as Record<string, unknown>;
  const problemId = word(r["problemId"], 80);
  if (!finite(r["at"]) || problemId === null || !REASONS.includes(r["reason"] as WrongReason)) return null;
  return {
    at: Math.floor(r["at"] / MINUTE_MS) * MINUTE_MS,
    serviceSeconds: finite(r["serviceSeconds"]) && r["serviceSeconds"] >= 0 ? Math.round(r["serviceSeconds"]) : 0,
    problemId,
    advice: typeof r["advice"] === "string" ? r["advice"].slice(0, 200) : "",
    reason: r["reason"] as WrongReason,
    moment: word(r["moment"], 40),
    profileId: word(r["profileId"], 80),
  };
}

export async function loadWrong(db: IDBDatabase): Promise<WrongEntry[]> {
  const raw = await loadSetting<unknown>(db, WRONG_LOG_KEY);
  if (!Array.isArray(raw)) return [];
  return raw.map(sanitiseWrong).filter((e): e is WrongEntry => e !== null);
}

export async function recordWrong(db: IDBDatabase, entry: WrongEntry): Promise<number> {
  const entries = await loadWrong(db);
  entries.push(entry);
  const kept = entries.slice(-MAX_WRONG);
  await saveSetting(db, WRONG_LOG_KEY, kept);
  return kept.length;
}

export async function clearWrong(db: IDBDatabase): Promise<void> {
  await deleteSetting(db, WRONG_LOG_KEY);
}

/** How often each problem was called wrong, and why, most-called first. This is what Daniel reads to retune a problem. */
export function wrongSummary(entries: readonly WrongEntry[]): Array<{ problemId: string; count: number; reasons: Partial<Record<WrongReason, number>> }> {
  const by = new Map<string, { problemId: string; count: number; reasons: Partial<Record<WrongReason, number>> }>();
  for (const e of entries) {
    const row = by.get(e.problemId) ?? { problemId: e.problemId, count: 0, reasons: {} };
    row.count += 1;
    row.reasons[e.reason] = (row.reasons[e.reason] ?? 0) + 1;
    by.set(e.problemId, row);
  }
  return [...by.values()].sort((a, b) => b.count - a.count || a.problemId.localeCompare(b.problemId));
}

export function wrongToText(entries: WrongEntry[]): string {
  return JSON.stringify({ kind: "eti-thats-wrong", summary: wrongSummary(entries), entries }, null, 2);
}

export async function shareWrong(entries: WrongEntry[], t: Pick<ShareTargets, "navigator"> & { download?: ShareTargets["download"] }): Promise<"shared" | "copied" | "downloaded" | "cancelled"> {
  const text = wrongToText(entries);
  if (t.navigator.share) {
    try {
      await t.navigator.share({ title: "Etí: what was wrong", text });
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
  (t.download ?? browserDownload)(new Blob([text], { type: "application/json" }), "eti-thats-wrong.json");
  return "downloaded";
}
