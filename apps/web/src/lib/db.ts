/**
 * One IndexedDB database for everything Etí keeps on the phone. Each feature adds its
 * stores in its own numbered step, so an upgrade never loses what an earlier version saved.
 */

export const DB_NAME = "eti";

const MIGRATIONS: Array<(db: IDBDatabase) => void> = [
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
];

export function openDb(factory: IDBFactory = indexedDB): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = factory.open(DB_NAME, MIGRATIONS.length);
    request.onupgradeneeded = (event) => {
      const db = request.result;
      for (let v = event.oldVersion; v < MIGRATIONS.length; v++) (MIGRATIONS[v] as (db: IDBDatabase) => void)(db);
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
