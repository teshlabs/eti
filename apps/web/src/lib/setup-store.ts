import { committed, done } from "./db";
import { CURRENT_SETUP_KEY, newSetup, sanitiseSetupRow, sortSetups, type Setup } from "./setups";
import { loadSetting, saveSetting } from "./settings";

/** Saved setups in IndexedDB, one row each. */

export async function listSetups(db: IDBDatabase, now = Date.now()): Promise<Setup[]> {
  const rows = (await done(db.transaction("setups").objectStore("setups").getAll())) as unknown[];
  return sortSetups(rows.map((r) => sanitiseSetupRow(r, now)).filter((s): s is Setup => s !== null));
}

export async function saveSetupRow(db: IDBDatabase, setup: Setup): Promise<void> {
  const tx = db.transaction("setups", "readwrite");
  tx.objectStore("setups").put(setup);
  await committed(tx);
}

/** Deletes the setup and the services filed under it. The caller confirms by name first. */
export async function deleteSetupRow(db: IDBDatabase, id: string): Promise<void> {
  const tx = db.transaction(["setups", "services"], "readwrite");
  tx.objectStore("setups").delete(id);
  const services = tx.objectStore("services");
  const cursor = services.openCursor();
  cursor.onsuccess = () => {
    const c = cursor.result;
    if (!c) return;
    if ((c.value as { setupId?: string }).setupId === id) c.delete();
    c.continue();
  };
  await committed(tx);
}

export async function currentSetupId(db: IDBDatabase): Promise<string | null> {
  const id = await loadSetting<unknown>(db, CURRENT_SETUP_KEY);
  return typeof id === "string" ? id : null;
}

export async function setCurrentSetupId(db: IDBDatabase, id: string): Promise<void> {
  await saveSetting(db, CURRENT_SETUP_KEY, id);
}

/**
 * Everything Home needs on start: all setups and which one is current. A phone with none gets a
 * first one so there is always something to open. A current id that points at nothing falls back to the first.
 */
export async function loadSetups(db: IDBDatabase, now = Date.now()): Promise<{ setups: Setup[]; current: Setup }> {
  let setups = await listSetups(db, now);
  if (setups.length === 0) {
    const first = newSetup("My church", now);
    await saveSetupRow(db, first);
    await setCurrentSetupId(db, first.id);
    setups = [first];
  }
  const id = await currentSetupId(db);
  const current = setups.find((s) => s.id === id) ?? (setups[0] as Setup);
  if (current.id !== id) await setCurrentSetupId(db, current.id);
  return { setups, current };
}
