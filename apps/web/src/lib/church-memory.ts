import { upgradeReport, upgradeSnapshot, type ServiceProblems, type ServiceReport, type ServiceSnapshot } from "@eti/engine";
import { committed, done } from "./db";
import { deleteSetting, loadSetting, saveSetting } from "./settings";

/**
 * What Etí remembers about the church between Sundays: every finished service with its report, so
 * Home can list past services and carry last Sunday's list forward; and the service in progress,
 * saved every few seconds, so a crash or a closed tab does not lose it. All of it stays on the
 * phone.
 */

export interface StoredService {
  id: number;
  startedAt: number;
  /** The setup this service was heard in. Services saved before setups existed are given the migrated setup. */
  setupId?: string;
  report: ServiceReport;
  /** The numbers the report came from, kept so a better report can be built later. */
  snapshot: ServiceSnapshot;
}

export interface ServiceSummary {
  id: number;
  startedAt: number;
  durationSeconds: number;
  headline: string;
  inRangeShare: number | null;
}

/** About a year of Sundays. Older ones are dropped so the phone is never filled by history. */
export const KEEP_SERVICES = 60;

export async function saveService(db: IDBDatabase, snapshot: ServiceSnapshot, report: ServiceReport, setupId?: string): Promise<void> {
  const tx = db.transaction("services", "readwrite");
  const store = tx.objectStore("services");
  store.put({ id: snapshot.startedAt, startedAt: snapshot.startedAt, ...(setupId ? { setupId } : {}), report, snapshot } satisfies StoredService);
  // The limit is per setup, so a busy branch does not push another setup's history out.
  const all = (await done(store.getAll())) as StoredService[];
  const mine = all.filter((s) => s.setupId === setupId).sort((a, b) => b.startedAt - a.startedAt);
  for (const old of mine.slice(KEEP_SERVICES)) store.delete(old.id);
  await committed(tx);
}

export async function listServices(db: IDBDatabase, setupId?: string): Promise<ServiceSummary[]> {
  const all = ((await done(db.transaction("services").objectStore("services").getAll())) as StoredService[]).filter((s) => setupId === undefined || s.setupId === setupId);
  return all
    .sort((a, b) => b.startedAt - a.startedAt)
    .map((s) => ({ id: s.id, startedAt: s.startedAt, durationSeconds: s.report.durationSeconds, headline: s.report.headline, inRangeShare: s.report.inRangeShare }));
}

export async function loadService(db: IDBDatabase, id: number): Promise<StoredService | null> {
  const stored = (await done(db.transaction("services").objectStore("services").get(id))) as StoredService | undefined;
  return stored ? { ...stored, report: upgradeReport(stored.report), snapshot: upgradeSnapshot(stored.snapshot) } : null;
}

export async function deleteService(db: IDBDatabase, id: number): Promise<void> {
  const tx = db.transaction("services", "readwrite");
  tx.objectStore("services").delete(id);
  await committed(tx);
}

/** Last Sunday's list, for Home. Empty before the first service. */
export async function lastSunday(db: IDBDatabase, setupId?: string): Promise<{ startedAt: number; notes: string[] } | null> {
  const list = await listServices(db, setupId);
  const newest = list[0];
  if (!newest) return null;
  const stored = await loadService(db, newest.id);
  return stored ? { startedAt: stored.startedAt, notes: stored.report.nextSunday } : null;
}

/** What recent services held, newest first, for the long-run room note. Reads only the problem tallies, never audio. */
export async function recentProblems(db: IDBDatabase, setupId: string | undefined, limit: number): Promise<ServiceProblems[]> {
  const all = ((await done(db.transaction("services").objectStore("services").getAll())) as StoredService[]).filter((s) => setupId === undefined || s.setupId === setupId);
  return all
    .sort((a, b) => b.startedAt - a.startedAt)
    .slice(0, limit)
    // Older saves may lack a field; an empty tally is the safe reading of a service that recorded nothing.
    .map((s) => ({ durationSeconds: s.snapshot?.durationSeconds ?? s.report.durationSeconds, problemSeconds: s.snapshot?.problemSeconds ?? {}, rings: s.snapshot?.rings ?? s.report.rings ?? [] }));
}

const SESSION_KEY = "current-service";

export interface SavedSession {
  snapshot: ServiceSnapshot;
  /** Wall-clock time of the save, in milliseconds. */
  savedAt: number;
  /** The setup the service was running in. Absent in sessions saved before setups. */
  setupId?: string;
}

export async function saveSession(db: IDBDatabase, snapshot: ServiceSnapshot, now = Date.now(), setupId?: string): Promise<void> {
  await saveSetting<SavedSession>(db, SESSION_KEY, { snapshot, savedAt: now, ...(setupId ? { setupId } : {}) });
}

export async function clearSession(db: IDBDatabase): Promise<void> {
  await deleteSetting(db, SESSION_KEY);
}

/** A service saved less than this long ago can be picked up again. A longer gap means last week's service was never ended. */
export const RESUME_WINDOW_MS = 6 * 3600 * 1000;

export async function loadSession(db: IDBDatabase, now = Date.now()): Promise<SavedSession | null> {
  const saved = await loadSetting<SavedSession>(db, SESSION_KEY);
  if (!saved || saved.snapshot?.version !== 1) return null;
  return now - saved.savedAt <= RESUME_WINDOW_MS ? { ...saved, snapshot: upgradeSnapshot(saved.snapshot) } : null;
}

/** A saved session too old to resume is still a service that happened; it is finished into a report, not thrown away. */
export async function loadStaleSession(db: IDBDatabase, now = Date.now()): Promise<SavedSession | null> {
  const saved = await loadSetting<SavedSession>(db, SESSION_KEY);
  if (!saved || saved.snapshot?.version !== 1) return null;
  return now - saved.savedAt > RESUME_WINDOW_MS ? { ...saved, snapshot: upgradeSnapshot(saved.snapshot) } : null;
}
