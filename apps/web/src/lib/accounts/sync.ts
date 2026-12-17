import type { Remote, RemoteChange, RemoteRecord, RecordKind } from "./remote";
import type { AccountStore } from "./store";
import type { Venue, VenueSetup } from "./types";

/**
 * Settings sync for a signed-in account: the venues and setups on this phone and on the server
 * become the same. Audio is never part of it (the server refuses anything that looks like audio).
 *
 * What this phone remembers, per account, is in SyncState: the server rev it last pulled, and for
 * each record the rev and updatedAt it last agreed with the server on. A record is changed here when
 * its updatedAt moved past that; deleted here when it is remembered but gone.
 *
 * When both sides changed the same record, nothing is lost:
 * - a setup (inputs, mixer, taught band) keeps the server copy under its id and this phone's version
 *   as a copy named "... (this phone)", which then syncs too;
 * - a venue (name, room check, calibration) takes the newer of the two, by updatedAt;
 * - an edit beats a delete, on either side, so a deleted thing comes back rather than an edit vanishing.
 */

export interface SyncState {
  rev: number;
  known: Record<string, { rev: number; updatedAt: number }>;
}

export const emptySyncState = (): SyncState => ({ rev: 0, known: {} });

const STATE_KEY = (accountId: string): string => `eti.sync.${accountId}`;

export function loadSyncState(storage: Pick<Storage, "getItem"> | null, accountId: string): SyncState {
  try {
    const raw = storage?.getItem(STATE_KEY(accountId));
    if (!raw) return emptySyncState();
    const parsed = JSON.parse(raw) as SyncState;
    return typeof parsed.rev === "number" && parsed.known && typeof parsed.known === "object" ? parsed : emptySyncState();
  } catch {
    return emptySyncState();
  }
}

export function saveSyncState(storage: Pick<Storage, "setItem"> | null, accountId: string, state: SyncState): void {
  try {
    storage?.setItem(STATE_KEY(accountId), JSON.stringify(state));
  } catch {
    // Storage full or blocked: the next sync starts from what the server has and loses nothing here.
  }
}

export function clearSyncState(storage: Pick<Storage, "removeItem"> | null, accountId: string): void {
  try {
    storage?.removeItem(STATE_KEY(accountId));
  } catch {
    // Nothing to do.
  }
}

export interface SyncResult {
  state: SyncState;
  pulled: number;
  pushed: number;
  /** Setups kept twice because both sides changed them. */
  keptBoth: number;
}

const key = (kind: RecordKind, id: string): string => `${kind}:${id}`;

/** A JSON copy, so typed arrays and undefined fields travel the way the server will store them. */
const plain = <T>(value: T): Record<string, unknown> => JSON.parse(JSON.stringify(value)) as Record<string, unknown>;

/** True when the two say the same thing, apart from when they were saved. */
function sameContent(a: Record<string, unknown>, b: Record<string, unknown>): boolean {
  const strip = (r: Record<string, unknown>): string => JSON.stringify({ ...r, updatedAt: 0, ownerId: "" });
  return strip(a) === strip(b);
}

export interface SyncDeps {
  store: AccountStore;
  remote: Remote;
  token: string;
  ownerId: string;
  state: SyncState;
  now: () => number;
  newSetupId: () => string;
}

export async function syncOnce(deps: SyncDeps): Promise<SyncResult> {
  const { store, remote, token, ownerId, now } = deps;
  const state: SyncState = { rev: deps.state.rev, known: { ...deps.state.known } };
  let pulled = 0;
  let keptBoth = 0;

  async function local(kind: RecordKind, id: string): Promise<Venue | VenueSetup | null> {
    if (kind === "venue") {
      const v = await store.venue(id);
      return v && v.ownerId === ownerId ? v : null;
    }
    const s = await store.setup(id);
    if (!s) return null;
    const v = await store.venue(s.venueId);
    return v && v.ownerId === ownerId ? s : null;
  }
  const changedHere = (record: Venue | VenueSetup, k: string): boolean => {
    const known = state.known[k];
    return !known || record.updatedAt > known.updatedAt;
  };

  async function put(kind: RecordKind, body: Record<string, unknown>): Promise<void> {
    if (kind === "venue") await store.putVenue({ ...(body as unknown as Venue), ownerId });
    else await store.putSetup(body as unknown as VenueSetup);
  }
  async function remove(kind: RecordKind, id: string): Promise<void> {
    if (kind === "venue") await store.deleteVenue(id);
    else await store.deleteSetup(id);
  }

  /** Settles one server record against this phone's copy. False when it was already agreed. */
  async function settle(r: RemoteRecord): Promise<boolean> {
    const k = key(r.kind, r.id);
    const known = state.known[k];
    // Already agreed on this one, or newer (this phone's own pushes come back on the next pull).
    if (known && known.rev >= r.rev) return false;
    await settleNew(r, k, known);
    return true;
  }

  async function settleNew(r: RemoteRecord, k: string, known: { rev: number; updatedAt: number } | undefined): Promise<void> {
    const mine = await local(r.kind, r.id);
    const mineChanged = mine !== null && changedHere(mine, k);
    const mineDeleted = mine === null && known !== undefined;

    if (r.deleted || r.body === null) {
      // A venue deleted there takes its setups with it here, so one changed here keeps the venue too.
      const setupChangedHere = r.kind === "venue" && mine !== null && (await store.setups(r.id)).some((s) => changedHere(s, key("setup", s.id)));
      if (mineChanged || setupChangedHere) {
        // Edited here, deleted there: the edit wins and is pushed over the delete.
        state.known[k] = { rev: r.rev, updatedAt: -1 };
        return;
      }
      if (mine) await remove(r.kind, r.id);
      delete state.known[k];
      return;
    }
    if (!mine || !mineChanged || mineDeleted) {
      // New here, unchanged here, or deleted here while edited there (the edit wins): take the server copy.
      await put(r.kind, r.body);
      state.known[k] = { rev: r.rev, updatedAt: r.updatedAt };
      return;
    }
    // Both changed it.
    const mineBody = plain(mine);
    if (sameContent(mineBody, r.body)) {
      // Nothing to settle: agree on the server's rev and this phone's time, so it is not pushed again.
      state.known[k] = { rev: r.rev, updatedAt: mine.updatedAt };
      return;
    }
    if (r.kind === "venue") {
      if (r.updatedAt >= mine.updatedAt) {
        await put("venue", r.body);
        state.known[k] = { rev: r.rev, updatedAt: r.updatedAt };
      } else {
        // This phone's is newer: keep it, and push it over the server's.
        state.known[k] = { rev: r.rev, updatedAt: -1 };
      }
      return;
    }
    const setup = mine as VenueSetup;
    const t = now();
    await store.putSetup({ ...structuredClone(setup), id: deps.newSetupId(), name: `${setup.name} (this phone)`.slice(0, 60), createdAt: t, updatedAt: t });
    await put("setup", r.body);
    state.known[k] = { rev: r.rev, updatedAt: r.updatedAt };
    keptBoth++;
  }

  // 1. Pull what is new on the server. Venues first, so a setup always finds its venue.
  const fresh = await remote.pull(token, state.rev);
  const ordered = [...fresh.records].sort((a, b) => (a.kind === b.kind ? a.rev - b.rev : a.kind === "venue" ? -1 : 1));
  for (const r of ordered) if (await settle(r)) pulled++;
  state.rev = Math.max(state.rev, fresh.rev);

  // 2. Push what changed here, and settle any conflict the push reports; a conflict may add a copy, so go round again.
  let pushed = 0;
  for (let round = 0; round < 3; round++) {
    const changes: RemoteChange[] = [];
    const seen = new Set<string>();
    for (const v of await store.venues(ownerId)) {
      seen.add(key("venue", v.id));
      if (changedHere(v, key("venue", v.id))) changes.push({ kind: "venue", id: v.id, baseRev: state.known[key("venue", v.id)]?.rev ?? 0, body: plain(v), updatedAt: v.updatedAt });
      for (const s of await store.setups(v.id)) {
        seen.add(key("setup", s.id));
        if (changedHere(s, key("setup", s.id))) changes.push({ kind: "setup", id: s.id, baseRev: state.known[key("setup", s.id)]?.rev ?? 0, body: plain(s), updatedAt: s.updatedAt });
      }
    }
    for (const [k, known] of Object.entries(state.known)) {
      if (seen.has(k)) continue;
      const [kind, id] = k.split(/:(.*)/s) as [RecordKind, string];
      changes.push({ kind, id, baseRev: known.rev, body: null, updatedAt: now() });
    }
    if (changes.length === 0) break;
    // Venues go before setups, and deletes of setups before deletes of venues, in requests of at most 200.
    changes.sort((a, b) => rank(a) - rank(b));
    const conflicts: RemoteRecord[] = [];
    for (let i = 0; i < changes.length; i += 200) {
      const batch = changes.slice(i, i + 200);
      const result = await remote.push(token, batch);
      for (const a of result.applied) {
        const sent = batch.find((c) => c.kind === a.kind && c.id === a.id);
        if (!sent) continue;
        if (sent.body === null) delete state.known[key(a.kind, a.id)];
        else state.known[key(a.kind, a.id)] = { rev: a.rev, updatedAt: sent.updatedAt };
        pushed++;
      }
      // A delete of something the server never had comes back neither applied nor in conflict: forget it.
      for (const c of batch) if (c.body === null && !result.applied.some((a) => a.kind === c.kind && a.id === c.id) && !result.conflicts.some((x) => x.kind === c.kind && x.id === c.id)) delete state.known[key(c.kind, c.id)];
      conflicts.push(...result.conflicts);
    }
    if (conflicts.length === 0) break;
    for (const r of conflicts) await settle(r);
  }
  return { state, pulled, pushed, keptBoth };
}

function rank(c: RemoteChange): number {
  if (c.body !== null) return c.kind === "venue" ? 0 : 1;
  return c.kind === "setup" ? 2 : 3;
}
