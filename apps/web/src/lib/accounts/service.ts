import { cleanName, newSetup, newSetupId, type Setup } from "../setups";
import type { MainWord, VenueType } from "../venue";
import { checkGoogleToken, googleClientId as buildClientId } from "./google";
import { composeSetup, splitSetup } from "./migrate";
import { EMAIL_PATTERN, MIN_PASSWORD_LENGTH, cleanEmail, hashPassword, verifyPassword } from "./password";
import { RemoteError, type Remote, type RemoteSession } from "./remote";
import type { AccountStore } from "./store";
import { clearSyncState, loadSyncState, saveSyncState, syncOnce, type SyncResult } from "./sync";
import { AuthError, GUEST_OWNER, type Account, type Pointer, type Venue, type VenueSetup } from "./types";

/**
 * The AuthProvider and the account operations, written once against AccountStore. A different
 * database later changes the store, never this file or any screen.
 */

export interface AuthProvider {
  signUpEmail(input: { name: string; email: string; password: string }): Promise<Account>;
  signInEmail(input: { email: string; password: string }): Promise<Account>;
  /** Takes the ID token Google Identity Services returns. */
  signInGoogle(idToken: string): Promise<Account>;
  continueAsGuest(): Promise<void>;
  signOut(): Promise<void>;
  /** The signed-in account, or null for a guest or nobody. */
  currentAccount(): Promise<Account | null>;
  /** True when a Google client id exists in build config. */
  googleReady(): boolean;
}

export interface AccountService extends AuthProvider {
  /** Account id, or GUEST_OWNER. */
  ownerId(): Promise<string>;
  welcomed(): Promise<boolean>;
  deleteAccount(): Promise<void>;
  /** Moves what a guest made on this device under the signed-in account. Returns how many venues moved. */
  adoptGuestData(): Promise<number>;
  guestVenueCount(): Promise<number>;

  venues(): Promise<Venue[]>;
  setupsOf(venueId: string): Promise<VenueSetup[]>;
  createVenue(input: { name: string; kind: VenueType; mainWord?: MainWord }): Promise<{ venue: Venue; setup: VenueSetup }>;
  renameVenue(venueId: string, name: string): Promise<Venue>;
  duplicateVenue(venueId: string): Promise<Venue>;
  deleteVenue(venueId: string): Promise<void>;
  createSetup(venueId: string, name: string): Promise<VenueSetup>;
  renameSetup(setupId: string, name: string): Promise<VenueSetup>;
  duplicateSetup(setupId: string): Promise<VenueSetup>;
  deleteSetup(setupId: string): Promise<void>;

  select(pointer: Pointer): Promise<void>;
  /** Where to land: the last pointer if it still exists, else the first venue and setup, else null. */
  landing(): Promise<{ venue: Venue; setup: VenueSetup; composed: Setup } | null>;
  /** Brings setups saved before accounts existed into the current owner. Existing ids are kept, so history still matches. */
  importSetups(old: readonly Setup[]): Promise<number>;
  saveComposed(edited: Setup): Promise<void>;

  /** True when this build has an accounts server, so the account can be used on other phones. */
  serverReady(): boolean;
  /** Asks the server to mail a reset link. The answer is the same whether or not the account exists. */
  requestReset(email: string): Promise<void>;
  /** Sets a new password from the link's token and signs this phone in. */
  confirmReset(token: string, password: string): Promise<Account>;
  /**
   * Makes this phone's venues and setups and the server's the same, for the signed-in account.
   * Null when there is nothing to sync with (no server in this build, a guest, or signed out there).
   */
  syncNow(): Promise<SyncResult | null>;
}

/** Where the server's session token for each account is kept on this phone. */
export interface TokenStore {
  get(accountId: string): string | null;
  set(accountId: string, token: string | null): void;
}

export function localTokenStore(storage: Pick<Storage, "getItem" | "setItem" | "removeItem"> | null): TokenStore {
  return {
    get: (id) => {
      try {
        return storage?.getItem(`eti.session.${id}`) ?? null;
      } catch {
        return null;
      }
    },
    set: (id, token) => {
      try {
        if (token) storage?.setItem(`eti.session.${id}`, token);
        else storage?.removeItem(`eti.session.${id}`);
      } catch {
        // Blocked storage: the phone simply stays signed out on the server.
      }
    },
  };
}

export interface ServiceOptions {
  store: AccountStore;
  now?: () => number;
  /** Lets tests use few iterations; production keeps the default. */
  hash?: typeof hashPassword;
  googleClientId?: string | null;
  /**
   * The accounts server. Absent: accounts live on this phone only, exactly as before the server
   * existed (the switch; the local path is kept whole).
   */
  remote?: Remote | null;
  tokens?: TokenStore;
  /** Where the sync remembers what it agreed with the server. */
  syncStorage?: Pick<Storage, "getItem" | "setItem" | "removeItem"> | null;
}

const SERVER_CODES = new Set(["email-taken", "bad-email", "weak-password", "bad-name", "wrong-credentials", "google-unavailable", "google-rejected", "too-many", "reset-expired"]);

/** The server's refusal as the error every screen already shows. */
function fromRemote(error: unknown): AuthError {
  if (error instanceof RemoteError) {
    if (error.offline) return new AuthError("offline", error.message);
    return new AuthError(SERVER_CODES.has(error.code) ? (error.code as AuthError["code"]) : "storage", error.message);
  }
  return new AuthError("storage", "Something went wrong. Try again.");
}

let idCounter = 0;
const newId = (prefix: string, now: number): string => `${prefix}-${now.toString(36)}-${(++idCounter).toString(36)}${Math.floor(Math.random() * 0x7fffffff).toString(36)}`;

export function createAccountService(options: ServiceOptions): AccountService {
  const { store } = options;
  const clock = options.now ?? Date.now;
  // Strictly increasing, so two things made in the same millisecond still keep the order they were made in.
  let last = 0;
  const now = (): number => (last = Math.max(last + 1, clock()));
  const hash = options.hash ?? hashPassword;
  const clientId = options.googleClientId === undefined ? buildClientId() : options.googleClientId;
  const remote = options.remote ?? null;
  const memoryTokens = new Map<string, string>();
  const tokens: TokenStore = options.tokens ?? { get: (id) => memoryTokens.get(id) ?? null, set: (id, t) => void (t ? memoryTokens.set(id, t) : memoryTokens.delete(id)) };
  const syncStorage = options.syncStorage ?? null;

  async function ownerId(): Promise<string> {
    return (await store.session()) ?? GUEST_OWNER;
  }
  const requireVenue = async (id: string): Promise<Venue> => {
    const v = await store.venue(id);
    if (!v) throw new Error("That venue no longer exists.");
    return v;
  };
  const requireSetup = async (id: string): Promise<VenueSetup> => {
    const s = await store.setup(id);
    if (!s) throw new Error("That setup no longer exists.");
    return s;
  };
  async function uniqueVenueName(owner: string, wanted: string, ignoreId?: string): Promise<string> {
    const taken = new Set((await store.venues(owner)).filter((v) => v.id !== ignoreId).map((v) => v.name.toLowerCase()));
    return uniqueOf(wanted, taken);
  }
  async function uniqueSetupName(venueId: string, wanted: string, ignoreId?: string): Promise<string> {
    const taken = new Set((await store.setups(venueId)).filter((s) => s.id !== ignoreId).map((s) => s.name.toLowerCase()));
    return uniqueOf(wanted, taken);
  }
  function uniqueOf(wanted: string, taken: Set<string>): string {
    const base = cleanName(wanted).slice(0, 37);
    if (!taken.has(base.toLowerCase())) return base;
    for (let n = 2; n < 1000; n++) if (!taken.has(`${base} ${n}`.toLowerCase())) return `${base} ${n}`;
    return base;
  }

  async function start(account: Account): Promise<Account> {
    await store.setSession(account.id);
    await store.setWelcomed(true);
    return account;
  }

  /**
   * The server's account becomes this phone's account under the same id. An account made on this
   * phone before (same email, another id) hands its venues over, so nothing made offline is left behind.
   * The password hash is kept on the phone too, so signing in still works with no internet.
   */
  async function fromServer(session: RemoteSession, password?: string): Promise<Account> {
    const byId = await store.accountById(session.account.id);
    const byEmail = await store.accountByEmail(session.account.email);
    const earlier = byId ?? byEmail;
    const account: Account = {
      id: session.account.id,
      name: session.account.name,
      email: session.account.email,
      method: session.account.method,
      password: password !== undefined ? await hash(password) : (earlier?.password ?? null),
      createdAt: earlier?.createdAt ?? now(),
    };
    if (byEmail && byEmail.id !== account.id) {
      for (const v of await store.venues(byEmail.id)) await store.putVenue({ ...v, ownerId: account.id, updatedAt: now() });
      const p = await store.pointer(byEmail.id);
      if (p && !(await store.pointer(account.id))) await store.setPointer(account.id, p);
      await store.deleteAccount(byEmail.id);
    }
    await store.putAccount(account);
    tokens.set(account.id, session.token);
    return start(account);
  }
  const service: AccountService = {
    ownerId,
    welcomed: () => store.welcomed(),
    googleReady: () => clientId !== null,

    async signUpEmail({ name, email, password }) {
      const cleanedName = name.trim().replace(/\s+/g, " ");
      const mail = cleanEmail(email);
      if (cleanedName === "") throw new AuthError("bad-name", "Tell us what to call you.");
      if (!EMAIL_PATTERN.test(mail)) throw new AuthError("bad-email", "That email address does not look right.");
      if (password.length < MIN_PASSWORD_LENGTH) throw new AuthError("weak-password", `Use at least ${MIN_PASSWORD_LENGTH} characters for the password.`);
      if (await store.accountByEmail(mail)) throw new AuthError("email-taken", "There is already an account with that email on this phone. Sign in instead.");
      if (remote) {
        try {
          return await fromServer(await remote.signUp({ name: cleanedName, email: mail, password }), password);
        } catch (error) {
          // With no internet the account is made on this phone; the next sign-in puts it on the server.
          if (!(error instanceof RemoteError && error.offline)) throw fromRemote(error);
        }
      }
      const account: Account = { id: newId("a", now()), name: cleanedName.slice(0, 60), email: mail, method: "email", password: await hash(password), createdAt: now() };
      await store.putAccount(account);
      return start(account);
    },

    async signInEmail({ email, password }) {
      if (remote) {
        try {
          return await fromServer(await remote.signIn({ email: cleanEmail(email), password }), password);
        } catch (error) {
          if (!(error instanceof RemoteError)) throw fromRemote(error);
          // Offline: the phone's own copy of the account signs in, as before.
          // Refused by the server: an account made on this phone before the server existed may not be
          // there yet. If this phone knows it and the password is right, sign in here and put it up.
          if (!error.offline && error.code !== "wrong-credentials") throw fromRemote(error);
          const mine = await store.accountByEmail(cleanEmail(email));
          if (!error.offline) {
            if (!mine || !mine.password || !(await verifyPassword(password, mine.password))) throw fromRemote(error);
            try {
              return await fromServer(await remote.signUp({ name: mine.name, email: mine.email, password }), password);
            } catch {
              // Someone else holds that email on the server: this account stays on this phone only.
              return start(mine);
            }
          }
        }
      }
      const account = await store.accountByEmail(cleanEmail(email));
      // The same message for a missing account and a wrong password, so the form does not reveal which emails exist.
      const wrong = new AuthError("wrong-credentials", "That email and password do not match.");
      if (!account) throw wrong;
      if (account.method === "google" || !account.password) throw new AuthError("wrong-credentials", "That account signs in with Google. Use the Google button.");
      if (!(await verifyPassword(password, account.password))) throw wrong;
      return start(account);
    },

    async signInGoogle(idToken) {
      if (remote) {
        try {
          return await fromServer(await remote.google(idToken));
        } catch (error) {
          // Offline, or Google not set up on the server yet: check the token here as before.
          if (!(error instanceof RemoteError) || !(error.offline || error.code === "google-unavailable")) throw fromRemote(error);
        }
      }
      if (!clientId) throw new AuthError("google-unavailable", "Google sign-in is being set up. Use email for now, or continue without an account.");
      const p = checkGoogleToken(idToken, clientId, now());
      const existing = await store.accountByEmail(p.email);
      if (existing) return start(existing);
      const account: Account = { id: newId("a", now()), name: p.name.slice(0, 60), email: p.email, method: "google", password: null, createdAt: now() };
      await store.putAccount(account);
      return start(account);
    },

    async continueAsGuest() {
      await store.setSession(null);
      await store.setWelcomed(true);
    },
    async signOut() {
      const id = await store.session();
      const token = id ? tokens.get(id) : null;
      if (id && token && remote) {
        // Best effort: if the server cannot be reached the token still leaves this phone.
        await remote.signOut(token).catch(() => undefined);
      }
      if (id) tokens.set(id, null);
      await store.setSession(null);
    },
    async currentAccount() {
      const id = await store.session();
      return id ? store.accountById(id) : null;
    },
    async deleteAccount() {
      const id = await store.session();
      if (!id) return;
      const token = tokens.get(id);
      if (token && remote) {
        // The server copy goes first, so a deleted account never lingers there.
        try {
          await remote.deleteAccount(token);
        } catch (error) {
          if (error instanceof RemoteError && error.offline) throw new AuthError("offline", "Deleting your account needs the internet, so the copy on the server goes too. Try again when you are online.");
          if (!(error instanceof RemoteError && error.status === 401)) throw fromRemote(error);
        }
        tokens.set(id, null);
      }
      clearSyncState(syncStorage, id);
      await store.deleteAccount(id);
    },

    async guestVenueCount() {
      return (await store.venues(GUEST_OWNER)).length;
    },
    async adoptGuestData() {
      const owner = await ownerId();
      if (owner === GUEST_OWNER) return 0;
      const guest = await store.venues(GUEST_OWNER);
      for (const v of guest) await store.putVenue({ ...v, ownerId: owner, name: await uniqueVenueName(owner, v.name), updatedAt: now() });
      const gp = await store.pointer(GUEST_OWNER);
      if (gp && !(await store.pointer(owner))) await store.setPointer(owner, gp);
      await store.setPointer(GUEST_OWNER, null);
      return guest.length;
    },

    async venues() {
      return (await store.venues(await ownerId())).sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));
    },
    async setupsOf(venueId) {
      return (await store.setups(venueId)).sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));
    },

    async createVenue({ name, kind, mainWord }) {
      const owner = await ownerId();
      const t = now();
      const venue: Venue = { id: newId("v", t), ownerId: owner, name: await uniqueVenueName(owner, name), kind, mainWord: mainWord ?? "Main", room: null, calibration: null, createdAt: t, updatedAt: t };
      const fresh = newSetup("Sunday service", t, { venue: kind, mainWord: venue.mainWord });
      const setup: VenueSetup = { id: newSetupId(t), venueId: venue.id, name: "Sunday service", configured: false, inputs: fresh.inputs, mixer: fresh.mixer, balance: null, createdAt: t, updatedAt: t };
      await store.putVenue(venue);
      await store.putSetup(setup);
      await store.setPointer(owner, { venueId: venue.id, setupId: setup.id });
      return { venue, setup };
    },
    async renameVenue(venueId, name) {
      const v = await requireVenue(venueId);
      const next = { ...v, name: await uniqueVenueName(v.ownerId, name, v.id), updatedAt: now() };
      await store.putVenue(next);
      return next;
    },
    async duplicateVenue(venueId) {
      const v = await requireVenue(venueId);
      const t = now();
      const copy: Venue = { ...structuredClone(v), id: newId("v", t), name: await uniqueVenueName(v.ownerId, `${v.name} copy`), createdAt: t, updatedAt: t };
      await store.putVenue(copy);
      for (const s of await store.setups(v.id)) {
        // Taught balance is the sound of one PA in one room, so a copy is taught again.
        await store.putSetup({ ...structuredClone(s), id: newSetupId(t), venueId: copy.id, balance: null, createdAt: t, updatedAt: t });
      }
      return copy;
    },
    async deleteVenue(venueId) {
      const v = await requireVenue(venueId);
      await store.deleteVenue(venueId);
      const p = await store.pointer(v.ownerId);
      if (p?.venueId === venueId) await store.setPointer(v.ownerId, null);
    },

    async createSetup(venueId, name) {
      const v = await requireVenue(venueId);
      const t = now();
      const fresh = newSetup(name, t, { venue: v.kind, mainWord: v.mainWord });
      const setup: VenueSetup = { id: newSetupId(t), venueId, name: await uniqueSetupName(venueId, name), configured: false, inputs: fresh.inputs, mixer: fresh.mixer, balance: null, createdAt: t, updatedAt: t };
      await store.putSetup(setup);
      return setup;
    },
    async renameSetup(setupId, name) {
      const s = await requireSetup(setupId);
      const next = { ...s, name: await uniqueSetupName(s.venueId, name, s.id), updatedAt: now() };
      await store.putSetup(next);
      return next;
    },
    async duplicateSetup(setupId) {
      const s = await requireSetup(setupId);
      const t = now();
      const copy: VenueSetup = { ...structuredClone(s), id: newSetupId(t), name: await uniqueSetupName(s.venueId, `${s.name} copy`), balance: null, configured: true, createdAt: t, updatedAt: t };
      await store.putSetup(copy);
      return copy;
    },
    async deleteSetup(setupId) {
      const s = await requireSetup(setupId);
      if ((await store.setups(s.venueId)).length <= 1) throw new Error("A venue needs at least one setup. Delete the venue instead.");
      await store.deleteSetup(setupId);
      const v = await requireVenue(s.venueId);
      const p = await store.pointer(v.ownerId);
      if (p?.setupId === setupId) await store.setPointer(v.ownerId, null);
    },

    async select(pointer) {
      const v = await requireVenue(pointer.venueId);
      const s = await requireSetup(pointer.setupId);
      if (s.venueId !== v.id) throw new Error("That setup belongs to a different venue.");
      await store.setPointer(v.ownerId, pointer);
    },
    async landing() {
      const owner = await ownerId();
      const p = await store.pointer(owner);
      let venue = p ? await store.venue(p.venueId) : null;
      let setup = p && venue ? await store.setup(p.setupId) : null;
      if (venue && setup && (setup.venueId !== venue.id || venue.ownerId !== owner)) setup = null;
      if (!venue || !setup) {
        venue = (await service.venues())[0] ?? null;
        setup = venue ? ((await service.setupsOf(venue.id))[0] ?? null) : null;
      }
      if (!venue || !setup) return null;
      if (p?.venueId !== venue.id || p.setupId !== setup.id) await store.setPointer(owner, { venueId: venue.id, setupId: setup.id });
      return { venue, setup, composed: composeSetup(venue, setup) };
    },

    async importSetups(old) {
      const owner = await ownerId();
      let moved = 0;
      for (const o of old) {
        if (await store.venue(o.id)) continue;
        const { venue, setup } = splitSetup(o, owner);
        await store.putVenue(venue);
        await store.putSetup(setup);
        moved++;
      }
      return moved;
    },
    async saveComposed(edited) {
      const s = await requireSetup(edited.id);
      const v = await requireVenue(s.venueId);
      const t = now();
      await store.putVenue({ ...v, kind: edited.venue, mainWord: edited.mainWord, room: edited.room, calibration: edited.calibration, updatedAt: t });
      await store.putSetup({ ...s, name: cleanName(edited.name, s.name), configured: edited.configured, inputs: edited.inputs, mixer: edited.mixer, balance: edited.balance, updatedAt: t });
    },

    serverReady: () => remote !== null,
    async requestReset(email) {
      if (!remote) throw new AuthError("no-server", "Resetting by email is not set up in this version of Etí.");
      const mail = cleanEmail(email);
      if (!EMAIL_PATTERN.test(mail)) throw new AuthError("bad-email", "That email address does not look right.");
      try {
        await remote.requestReset(mail);
      } catch (error) {
        throw fromRemote(error);
      }
    },
    async confirmReset(token, password) {
      if (!remote) throw new AuthError("no-server", "Resetting by email is not set up in this version of Etí.");
      if (password.length < MIN_PASSWORD_LENGTH) throw new AuthError("weak-password", `Use at least ${MIN_PASSWORD_LENGTH} characters for the password.`);
      try {
        return await fromServer(await remote.confirmReset(token, password), password);
      } catch (error) {
        throw error instanceof AuthError ? error : fromRemote(error);
      }
    },
    async syncNow() {
      const id = await store.session();
      const token = id ? tokens.get(id) : null;
      if (!remote || !id || !token) return null;
      try {
        const result = await syncOnce({ store, remote, token, ownerId: id, state: loadSyncState(syncStorage, id), now, newSetupId: () => newSetupId(now()) });
        saveSyncState(syncStorage, id, result.state);
        return result;
      } catch (error) {
        // Signed out on the server (the password was reset elsewhere, or the session ran out): stay
        // signed in on this phone and stop syncing until the next sign-in.
        if (error instanceof RemoteError && error.status === 401) tokens.set(id, null);
        return null;
      }
    },
  };
  return service;
}
