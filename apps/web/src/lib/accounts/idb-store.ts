import { committed, done } from "../db";
import type { AccountStore } from "./store";
import type { Account, Pointer, Venue, VenueSetup } from "./types";

/**
 * AccountStore on the same IndexedDB database as everything else (stores added in db.ts step 8).
 * Meta values (session, welcomed, pointers) live in one small `accountMeta` store by key.
 */

interface Meta {
  key: string;
  value: unknown;
}

export function createIdbStore(db: IDBDatabase): AccountStore {
  const get = <T>(store: string, key: IDBValidKey): Promise<T | null> => done(db.transaction(store).objectStore(store).get(key) as IDBRequest<T | undefined>).then((v) => v ?? null);
  const all = <T>(store: string): Promise<T[]> => done(db.transaction(store).objectStore(store).getAll() as IDBRequest<T[]>);
  async function put(store: string, value: unknown): Promise<void> {
    const tx = db.transaction(store, "readwrite");
    tx.objectStore(store).put(value);
    await committed(tx);
  }
  const meta = async <T>(key: string): Promise<T | null> => ((await get<Meta>("accountMeta", key))?.value ?? null) as T | null;
  const setMeta = (key: string, value: unknown): Promise<void> => put("accountMeta", { key, value } satisfies Meta);

  function removeVenueIn(tx: IDBTransaction, venueId: string): void {
    tx.objectStore("venues").delete(venueId);
    const cursor = tx.objectStore("venueSetups").index("venueId").openCursor(venueId);
    cursor.onsuccess = () => {
      const c = cursor.result;
      if (!c) return;
      c.delete();
      c.continue();
    };
  }

  return {
    accountById: (id) => get<Account>("accounts", id),
    async accountByEmail(email) {
      return (await done(db.transaction("accounts").objectStore("accounts").index("email").get(email) as IDBRequest<Account | undefined>)) ?? null;
    },
    putAccount: (a) => put("accounts", a),
    async deleteAccount(id) {
      const owned = (await all<Venue>("venues")).filter((v) => v.ownerId === id);
      const tx = db.transaction(["accounts", "venues", "venueSetups", "accountMeta"], "readwrite");
      tx.objectStore("accounts").delete(id);
      for (const v of owned) removeVenueIn(tx, v.id);
      tx.objectStore("accountMeta").delete(`pointer:${id}`);
      const session = tx.objectStore("accountMeta").get("session") as IDBRequest<Meta | undefined>;
      session.onsuccess = () => {
        if (session.result?.value === id) tx.objectStore("accountMeta").put({ key: "session", value: null } satisfies Meta);
      };
      await committed(tx);
    },
    async venues(ownerId) {
      return (await done(db.transaction("venues").objectStore("venues").index("ownerId").getAll(ownerId) as IDBRequest<Venue[]>)) ?? [];
    },
    venue: (id) => get<Venue>("venues", id),
    putVenue: (v) => put("venues", v),
    async deleteVenue(id) {
      const tx = db.transaction(["venues", "venueSetups"], "readwrite");
      removeVenueIn(tx, id);
      await committed(tx);
    },
    async setups(venueId) {
      return (await done(db.transaction("venueSetups").objectStore("venueSetups").index("venueId").getAll(venueId) as IDBRequest<VenueSetup[]>)) ?? [];
    },
    setup: (id) => get<VenueSetup>("venueSetups", id),
    putSetup: (s) => put("venueSetups", s),
    async deleteSetup(id) {
      const tx = db.transaction("venueSetups", "readwrite");
      tx.objectStore("venueSetups").delete(id);
      await committed(tx);
    },
    async session() {
      return (await meta<string | null>("session")) ?? null;
    },
    setSession: (id) => setMeta("session", id),
    async welcomed() {
      return (await meta<boolean>("welcomed")) === true;
    },
    setWelcomed: (v) => setMeta("welcomed", v),
    pointer: (ownerId) => meta<Pointer>(`pointer:${ownerId}`),
    async setPointer(ownerId, p) {
      if (p) await setMeta(`pointer:${ownerId}`, p);
      else {
        const tx = db.transaction("accountMeta", "readwrite");
        tx.objectStore("accountMeta").delete(`pointer:${ownerId}`);
        await committed(tx);
      }
    },
  };
}
