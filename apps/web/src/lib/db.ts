/**
 * One IndexedDB database for everything Etí keeps on the phone. Each feature adds its
 * stores in its own numbered step, so an upgrade never loses what an earlier version saved.
 */

import { hasLegacyRows, legacyToSetup } from "./legacy-setup";
import { sanitiseSetupRow } from "./setups";

export const DB_NAME = "eti";

/** A numbered step. It gets the upgrade transaction too, so it can read what earlier versions saved. */
type Migration = (db: IDBDatabase, tx: IDBTransaction) => void;

const MIGRATIONS: Migration[] = [
  // 1: session recordings
  (db) => {
    db.createObjectStore("sessions", { keyPath: "id" });
    db.createObjectStore("chunks", { keyPath: ["sessionId", "index"] });
  },
  // 2: small settings and results kept by key, such as the level calibration
  (db) => {
    db.createObjectStore("settings", { keyPath: "key" });
  },
  // 3: labels a person gives to stretches of a recording, for training and checking the recogniser
  (db) => {
    db.createObjectStore("labels", { keyPath: ["sessionId", "segment"] });
  },
  // 4: finished services and their reports, kept so Home can show past Sundays and last Sunday's list
  (db) => {
    db.createObjectStore("services", { keyPath: "id" });
  },
  // 5: saved setups. The one setup, mixer, room and calibration that earlier versions kept as
  // separate settings become a single setup named after the old church name, and every saved
  // service is filed under it. The old rows stay where they are, so nothing a church saved is lost.
  (db, tx) => {
    db.createObjectStore("setups", { keyPath: "id" });
    const settings = tx.objectStore("settings");
    const all = settings.getAll();
    all.onsuccess = () => {
      const rows = new Map<string, unknown>((all.result as Array<{ key: string; value: unknown }>).map((r) => [r.key, r.value]));
      const legacy = { setup: rows.get("setup"), mixer: rows.get("mixer"), room: rows.get("room"), calibration: rows.get("calibration") };
      if (!hasLegacyRows(legacy)) return;
      const setup = legacyToSetup(legacy, Date.now());
      tx.objectStore("setups").put(setup);
      settings.put({ key: "current-setup", value: setup.id });
      const cursor = tx.objectStore("services").openCursor();
      cursor.onsuccess = () => {
        const c = cursor.result;
        if (!c) return;
        c.update({ ...(c.value as object), setupId: setup.id });
        c.continue();
      };
    };
  },
  // 6: the band's learned sound. Every saved setup gets an empty `balance` until the band is taught
  // in the line check; nothing else changes.
  (_db, tx) => {
    const cursor = tx.objectStore("setups").openCursor();
    cursor.onsuccess = () => {
      const c = cursor.result;
      if (!c) return;
      const row = c.value as { balance?: unknown };
      if (row.balance === undefined) c.update({ ...row, balance: null });
      c.continue();
    };
  },
  // 7: which send feeds each stage monitor, and where the sub is fed from. Every saved setup gets one
  // feed per stage monitor it counts (the desk's first free aux or bus) and no sub feed until the
  // volunteer says. Done by the same repair that reads every setup row, so a damaged row is mended too.
  (_db, tx) => {
    const cursor = tx.objectStore("setups").openCursor();
    cursor.onsuccess = () => {
      const c = cursor.result;
      if (!c) return;
      const repaired = sanitiseSetupRow(c.value);
      if (repaired) c.update(repaired);
      c.continue();
    };
  },
  // 8: accounts, venues and the setups inside them. New stores only; the old `setups` store is left
  // alone, and the app brings its rows into a venue when the person first opens the new version.
  (db) => {
    const accounts = db.createObjectStore("accounts", { keyPath: "id" });
    accounts.createIndex("email", "email", { unique: true });
    const venues = db.createObjectStore("venues", { keyPath: "id" });
    venues.createIndex("ownerId", "ownerId");
    const venueSetups = db.createObjectStore("venueSetups", { keyPath: "id" });
    venueSetups.createIndex("venueId", "venueId");
    db.createObjectStore("accountMeta", { keyPath: "key" });
  },
];

export function openDb(factory: IDBFactory = indexedDB): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = factory.open(DB_NAME, MIGRATIONS.length);
    request.onupgradeneeded = (event) => {
      const db = request.result;
      const tx = request.transaction as IDBTransaction;
      for (let v = event.oldVersion; v < MIGRATIONS.length; v++) (MIGRATIONS[v] as Migration)(db, tx);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/** Wrap an IDBRequest as a promise. */
export function done<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/** Resolve when a transaction has committed. */
export function committed(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}
