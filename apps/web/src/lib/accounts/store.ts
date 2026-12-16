import type { Account, Pointer, Venue, VenueSetup } from "./types";

/**
 * Everything the accounts feature stores, behind one interface. The browser implementation is in
 * ./idb-store.ts; ./memory-store.ts is the second one, used by tests, and both must pass the same
 * contract tests. A server database later is a third implementation of exactly this.
 */
export interface AccountStore {
  accountById(id: string): Promise<Account | null>;
  accountByEmail(email: string): Promise<Account | null>;
  putAccount(account: Account): Promise<void>;
  /** Removes the account and everything it owns: venues, setups, pointer and session. */
  deleteAccount(id: string): Promise<void>;

  venues(ownerId: string): Promise<Venue[]>;
  venue(id: string): Promise<Venue | null>;
  putVenue(venue: Venue): Promise<void>;
  /** Removes the venue and its setups. */
  deleteVenue(id: string): Promise<void>;

  setups(venueId: string): Promise<VenueSetup[]>;
  setup(id: string): Promise<VenueSetup | null>;
  putSetup(setup: VenueSetup): Promise<void>;
  deleteSetup(id: string): Promise<void>;

  /** Which account is signed in: an account id, or null for a guest or signed out. */
  session(): Promise<string | null>;
  setSession(accountId: string | null): Promise<void>;
  /** True once the person has chosen a way in (sign in or guest), so the welcome is shown only once. */
  welcomed(): Promise<boolean>;
  setWelcomed(value: boolean): Promise<void>;
  pointer(ownerId: string): Promise<Pointer | null>;
  setPointer(ownerId: string, pointer: Pointer | null): Promise<void>;
}
