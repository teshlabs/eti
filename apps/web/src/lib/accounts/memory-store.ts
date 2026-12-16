import type { AccountStore } from "./store";
import type { Account, Pointer, Venue, VenueSetup } from "./types";

/** The second implementation of AccountStore. Plain maps, no browser. */
export function createMemoryStore(): AccountStore {
  const accounts = new Map<string, Account>();
  const venues = new Map<string, Venue>();
  const setups = new Map<string, VenueSetup>();
  const pointers = new Map<string, Pointer>();
  let signedIn: string | null = null;
  let welcomed = false;
  const copy = <T>(v: T): T => structuredClone(v);

  function dropVenue(id: string): void {
    venues.delete(id);
    for (const [k, s] of setups) if (s.venueId === id) setups.delete(k);
  }

  return {
    async accountById(id) {
      const a = accounts.get(id);
      return a ? copy(a) : null;
    },
    async accountByEmail(email) {
      for (const a of accounts.values()) if (a.email === email) return copy(a);
      return null;
    },
    async putAccount(a) {
      accounts.set(a.id, copy(a));
    },
    async deleteAccount(id) {
      accounts.delete(id);
      for (const v of [...venues.values()]) if (v.ownerId === id) dropVenue(v.id);
      pointers.delete(id);
      if (signedIn === id) signedIn = null;
    },
    async venues(ownerId) {
      return [...venues.values()].filter((v) => v.ownerId === ownerId).map(copy);
    },
    async venue(id) {
      const v = venues.get(id);
      return v ? copy(v) : null;
    },
    async putVenue(v) {
      venues.set(v.id, copy(v));
    },
    async deleteVenue(id) {
      dropVenue(id);
    },
    async setups(venueId) {
      return [...setups.values()].filter((s) => s.venueId === venueId).map(copy);
    },
    async setup(id) {
      const s = setups.get(id);
      return s ? copy(s) : null;
    },
    async putSetup(s) {
      setups.set(s.id, copy(s));
    },
    async deleteSetup(id) {
      setups.delete(id);
    },
    async session() {
      return signedIn;
    },
    async setSession(id) {
      signedIn = id;
    },
    async welcomed() {
      return welcomed;
    },
    async setWelcomed(v) {
      welcomed = v;
    },
    async pointer(ownerId) {
      const p = pointers.get(ownerId);
      return p ? { ...p } : null;
    },
    async setPointer(ownerId, p) {
      if (p) pointers.set(ownerId, { ...p });
      else pointers.delete(ownerId);
    },
  };
}
