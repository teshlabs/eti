import { upgradeReport, upgradeSnapshot, type ServiceReport, type ServiceSnapshot } from "@eti/engine";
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

export async function saveService(db: IDBDatabase, snapshot: ServiceSnapshot, report: ServiceReport): Promise<void> {
  const tx = db.transaction("services", "readwrite");
  const store = tx.objectStore("services");
  store.put({ id: snapshot.startedAt, startedAt: snapshot.startedAt, report, snapshot } satisfies StoredService);
  const keys = (await done(store.getAllKeys())) as number[];
  const extra = [...keys].sort((a, b) => b - a).slice(KEEP_SERVICES);
  for (const key of extra) store.delete(key);
  await committed(tx);
}

export async function listServices(db: IDBDatabase): Promise<ServiceSummary[]> {
  const all = (await done(db.transaction("services").objectStore("services").getAll())) as StoredService[];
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
export async function lastSunday(db: IDBDatabase): Promise<{ startedAt: number; notes: string[] } | null> {
  const list = await listServices(db);
  const newest = list[0];
  if (!newest) return null;
  const stored = await loadService(db, newest.id);
  return stored ? { startedAt: stored.startedAt, notes: stored.report.nextSunday } : null;
}

const SESSION_KEY = "current-service";

export interface SavedSession {
  snapshot: ServiceSnapshot;
  /** Wall-clock time of the save, in milliseconds. */
  savedAt: number;
}

export async function saveSession(db: IDBDatabase, snapshot: ServiceSnapshot, now = Date.now()): Promise<void> {
  await saveSetting<SavedSession>(db, SESSION_KEY, { snapshot, savedAt: now });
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
