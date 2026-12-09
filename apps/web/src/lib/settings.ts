import { committed, done } from "./db";

/** Small values kept by key in the `settings` store: setup, mixer, room results and the like. */

interface Row<T> {
  key: string;
  value: T;
}

export async function loadSetting<T>(db: IDBDatabase, key: string): Promise<T | null> {
  const row = await done(db.transaction("settings").objectStore("settings").get(key) as IDBRequest<Row<T> | undefined>);
  return row?.value ?? null;
}

export async function saveSetting<T>(db: IDBDatabase, key: string, value: T): Promise<void> {
  const tx = db.transaction("settings", "readwrite");
  tx.objectStore("settings").put({ key, value } satisfies Row<T>);
  await committed(tx);
}

export async function deleteSetting(db: IDBDatabase, key: string): Promise<void> {
  const tx = db.transaction("settings", "readwrite");
  tx.objectStore("settings").delete(key);
  await committed(tx);
}
