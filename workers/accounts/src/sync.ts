/**
 * The settings sync: venues and setups, never audio. Each account has one counter (accounts.rev)
 * raised on every write, and each record keeps the value it was written at. A phone pulls what is
 * newer than the last value it saw, and pushes each change with the rev it last saw for that record
 * (baseRev). If the server copy moved on since then, the write is refused and the server copy comes
 * back as a conflict, for the phone to settle (apps/web/src/lib/accounts/sync.ts keeps both).
 */

export const KINDS = ["venue", "setup"] as const;
export type Kind = (typeof KINDS)[number];

/** A setup with taught balance templates is a few tens of kilobytes; this is several times that. */
export const MAX_BODY_BYTES = 256 * 1024;
export const MAX_CHANGES = 200;
/**
 * The longest run of numbers a settings record may hold. Balance templates are third-octave spectra
 * (about 30 numbers per input); one second of sound is 48,000. So a record holding audio is refused.
 */
export const MAX_NUMBER_RUN = 4096;
const ID_PATTERN = /^[A-Za-z0-9_-]{1,80}$/;

export interface Change {
  kind: Kind;
  id: string;
  /** The rev the phone last saw for this record; 0 for one it made itself. */
  baseRev: number;
  /** The record, or null to delete it. */
  body: Record<string, unknown> | null;
  updatedAt: number;
}

export interface ServerRecord {
  kind: Kind;
  id: string;
  body: Record<string, unknown> | null;
  deleted: boolean;
  rev: number;
  updatedAt: number;
}

/** Why a change is refused, or null when it is fine. */
export function checkChange(raw: unknown): string | null {
  if (!raw || typeof raw !== "object") return "not an object";
  const c = raw as Record<string, unknown>;
  if (!KINDS.includes(c["kind"] as Kind)) return "only venues and setups sync";
  if (typeof c["id"] !== "string" || !ID_PATTERN.test(c["id"])) return "bad id";
  if (typeof c["baseRev"] !== "number" || !Number.isInteger(c["baseRev"]) || c["baseRev"] < 0) return "bad baseRev";
  if (typeof c["updatedAt"] !== "number" || !Number.isFinite(c["updatedAt"])) return "bad updatedAt";
  const body = c["body"];
  if (body === null) return null;
  if (typeof body !== "object" || Array.isArray(body)) return "bad body";
  if ((body as Record<string, unknown>)["id"] !== c["id"]) return "body id does not match";
  if (new TextEncoder().encode(JSON.stringify(body)).length > MAX_BODY_BYTES) return "record too large";
  if (longestNumberRun(body) > MAX_NUMBER_RUN) return "looks like audio, which never syncs";
  return null;
}

/** The longest array of numbers anywhere inside a value. */
export function longestNumberRun(value: unknown): number {
  if (!value || typeof value !== "object") return 0;
  const items: unknown[] = Array.isArray(value) ? value : Object.values(value);
  // A typed array sent as JSON arrives as an object of numbered keys, so a run of numbers is counted the same either way.
  let best = items.length > 0 && items.every((v) => typeof v === "number") ? items.length : 0;
  for (const item of items) if (item && typeof item === "object") best = Math.max(best, longestNumberRun(item));
  return best;
}
