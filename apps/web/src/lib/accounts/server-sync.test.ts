import { describe, expect, it } from "vitest";
import { createMemoryStore } from "./memory-store";
import { hashPassword } from "./password";
import { createRemote, RemoteError, resetTokenFrom, accountsUrl, type Remote, type RemoteChange, type RemoteRecord, type RemoteSession } from "./remote";
import { createAccountService, type AccountService } from "./service";
import { emptySyncState, loadSyncState, saveSyncState } from "./sync";
import { AuthError } from "./types";

const fastHash = (p: string) => hashPassword(p, 1000);

/**
 * An in-memory stand-in for workers/accounts with the same rules the worker's own tests check:
 * one rev counter per account, a change is refused (returned as a conflict) when the server's copy
 * is newer than the change's baseRev, and deletes leave a marker so other phones hear about them.
 */
function fakeServer() {
  type Row = RemoteRecord;
  const accounts = new Map<string, { id: string; name: string; email: string; password: string; rev: number }>();
  const sessions = new Map<string, string>();
  const records = new Map<string, Map<string, Row>>();
  const resets = new Map<string, string>();
  let next = 0;
  let online = true;
  const mail: string[] = [];

  const guard = () => {
    if (!online) throw new RemoteError(0, "offline", "offline");
  };
  const who = (token: string) => {
    const id = sessions.get(token);
    if (!id) throw new RemoteError(401, "signed-out", "signed out");
    return accounts.get(id)!;
  };
  const session = (id: string): RemoteSession => {
    const token = `token-${++next}-${"x".repeat(24)}`;
    sessions.set(token, id);
    const a = accounts.get(id)!;
    return { token, account: { id: a.id, name: a.name, email: a.email, method: "email" } };
  };
  const remote: Remote = {
    async signUp({ name, email, password }) {
      guard();
      if ([...accounts.values()].some((a) => a.email === email)) throw new RemoteError(409, "email-taken", "taken");
      const id = `acct-${++next}`;
      accounts.set(id, { id, name, email, password, rev: 0 });
      records.set(id, new Map());
      return session(id);
    },
    async signIn({ email, password }) {
      guard();
      const a = [...accounts.values()].find((x) => x.email === email);
      if (!a || a.password !== password) throw new RemoteError(401, "wrong-credentials", "wrong");
      return session(a.id);
    },
    async google() {
      guard();
      throw new RemoteError(503, "google-unavailable", "no google");
    },
    async signOut(token) {
      guard();
      sessions.delete(token);
    },
    async deleteAccount(token) {
      guard();
      const a = who(token);
      accounts.delete(a.id);
      records.delete(a.id);
      for (const [t, id] of sessions) if (id === a.id) sessions.delete(t);
    },
    async requestReset(email) {
      guard();
      const a = [...accounts.values()].find((x) => x.email === email);
      if (a) {
        const t = `reset-${++next}-${"y".repeat(24)}`;
        resets.set(t, a.id);
        mail.push(t);
      }
    },
    async confirmReset(token, password) {
      guard();
      const id = resets.get(token);
      if (!id) throw new RemoteError(400, "reset-expired", "expired");
      resets.delete(token);
      accounts.get(id)!.password = password;
      for (const [t, owner] of sessions) if (owner === id) sessions.delete(t);
      return session(id);
    },
    async pull(token, since) {
      guard();
      const a = who(token);
      const rows = [...records.get(a.id)!.values()].filter((r) => r.rev > since).sort((x, y) => x.rev - y.rev);
      return { rev: a.rev, records: rows.map((r) => structuredClone(r)) };
    },
    async push(token, changes: RemoteChange[]) {
      guard();
      const a = who(token);
      const mine = records.get(a.id)!;
      const applied: Array<{ kind: RemoteChange["kind"]; id: string; rev: number }> = [];
      const conflicts: RemoteRecord[] = [];
      for (const c of changes) {
        const k = `${c.kind}:${c.id}`;
        const current = mine.get(k);
        if (current && current.rev > c.baseRev) {
          conflicts.push(structuredClone(current));
          continue;
        }
        if (!current && c.body === null) continue;
        a.rev++;
        mine.set(k, { kind: c.kind, id: c.id, body: c.body === null ? null : structuredClone(c.body), deleted: c.body === null, rev: a.rev, updatedAt: c.updatedAt });
        applied.push({ kind: c.kind, id: c.id, rev: a.rev });
      }
      return { rev: a.rev, applied, conflicts };
    },
  };
  return {
    remote,
    mail,
    setOnline: (value: boolean) => void (online = value),
    count: (accountId: string) => [...(records.get(accountId)?.values() ?? [])].filter((r) => !r.deleted).length,
    accountIds: () => [...accounts.keys()],
  };
}

/** A phone: its own store, its own clock and its own storage, talking to the shared server. */
function phone(server: ReturnType<typeof fakeServer>, clock: { t: number }) {
  const data = new Map<string, string>();
  const storage = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), removeItem: (k: string) => void data.delete(k) };
  const store = createMemoryStore();
  const svc: AccountService = createAccountService({ store, hash: fastHash, googleClientId: null, now: () => clock.t, remote: server.remote, syncStorage: storage });
  return { svc, store, storage };
}

const names = async (svc: AccountService) => (await svc.venues()).map((v) => v.name).sort();
const setupNames = async (svc: AccountService) => (await Promise.all((await svc.venues()).map((v) => svc.setupsOf(v.id)))).flat().map((s) => s.name).sort();

describe("accounts on the server: two phones, one account", () => {
  it("puts a venue made on one phone onto the other, with its setup", async () => {
    const server = fakeServer();
    const clock = { t: 1000 };
    const a = phone(server, clock);
    const b = phone(server, clock);
    await a.svc.signUpEmail({ name: "Ada", email: "ada@example.com", password: "correct horse" });
    await a.svc.createVenue({ name: "Grace Chapel", kind: "church" });
    expect((await a.svc.syncNow())?.pushed).toBe(2);
    await b.svc.signInEmail({ email: "ada@example.com", password: "correct horse" });
    expect((await b.svc.syncNow())?.pulled).toBe(2);
    expect(await names(b.svc)).toEqual(["Grace Chapel"]);
    expect(await setupNames(b.svc)).toEqual(await setupNames(a.svc));
    // A second sync with nothing new sends and takes nothing.
    expect(await a.svc.syncNow()).toMatchObject({ pulled: 0, pushed: 0 });
  });

  it("carries a rename and a delete across", async () => {
    const server = fakeServer();
    const clock = { t: 1000 };
    const a = phone(server, clock);
    const b = phone(server, clock);
    await a.svc.signUpEmail({ name: "Ada", email: "ada@example.com", password: "correct horse" });
    const { venue } = await a.svc.createVenue({ name: "Hall", kind: "church" });
    const other = await a.svc.createVenue({ name: "Annex", kind: "church" });
    await a.svc.syncNow();
    await b.svc.signInEmail({ email: "ada@example.com", password: "correct horse" });
    await b.svc.syncNow();
    clock.t = 2000;
    await b.svc.renameVenue(venue.id, "Main hall");
    await b.svc.deleteVenue(other.venue.id);
    await b.svc.syncNow();
    await a.svc.syncNow();
    expect(await names(a.svc)).toEqual(["Main hall"]);
  });

  it("keeps both copies of a setup changed on both phones", async () => {
    const server = fakeServer();
    const clock = { t: 1000 };
    const a = phone(server, clock);
    const b = phone(server, clock);
    await a.svc.signUpEmail({ name: "Ada", email: "ada@example.com", password: "correct horse" });
    const { setup } = await a.svc.createVenue({ name: "Hall", kind: "church" });
    await a.svc.syncNow();
    await b.svc.signInEmail({ email: "ada@example.com", password: "correct horse" });
    await b.svc.syncNow();
    clock.t = 2000;
    await a.svc.renameSetup(setup.id, "Sunday A");
    clock.t = 2100;
    await b.svc.renameSetup(setup.id, "Sunday B");
    await a.svc.syncNow();
    const result = await b.svc.syncNow();
    expect(result?.keptBoth).toBe(1);
    expect(await setupNames(b.svc)).toEqual(["Sunday A", "Sunday B (this phone)"]);
    await a.svc.syncNow();
    expect(await setupNames(a.svc)).toEqual(["Sunday A", "Sunday B (this phone)"]);
  });

  it("takes the newer venue when both phones changed it", async () => {
    const server = fakeServer();
    const clock = { t: 1000 };
    const a = phone(server, clock);
    const b = phone(server, clock);
    await a.svc.signUpEmail({ name: "Ada", email: "ada@example.com", password: "correct horse" });
    const { venue } = await a.svc.createVenue({ name: "Hall", kind: "church" });
    await a.svc.syncNow();
    await b.svc.signInEmail({ email: "ada@example.com", password: "correct horse" });
    await b.svc.syncNow();
    clock.t = 3000;
    await a.svc.renameVenue(venue.id, "Newer name");
    clock.t = 2000;
    await b.svc.renameVenue(venue.id, "Older name");
    await b.svc.syncNow();
    await a.svc.syncNow();
    await b.svc.syncNow();
    expect(await names(a.svc)).toEqual(["Newer name"]);
    expect(await names(b.svc)).toEqual(["Newer name"]);
  });

  it("lets an edit win over a delete made on the other phone", async () => {
    const server = fakeServer();
    const clock = { t: 1000 };
    const a = phone(server, clock);
    const b = phone(server, clock);
    await a.svc.signUpEmail({ name: "Ada", email: "ada@example.com", password: "correct horse" });
    const { venue } = await a.svc.createVenue({ name: "Hall", kind: "church" });
    await a.svc.syncNow();
    await b.svc.signInEmail({ email: "ada@example.com", password: "correct horse" });
    await b.svc.syncNow();
    clock.t = 2000;
    await a.svc.deleteVenue(venue.id);
    await a.svc.syncNow();
    await b.svc.renameVenue(venue.id, "Kept");
    await b.svc.syncNow();
    await a.svc.syncNow();
    expect(await names(a.svc)).toEqual(["Kept"]);
    expect(await names(b.svc)).toEqual(["Kept"]);
  });

  it("keeps working with no internet and catches up afterwards", async () => {
    const server = fakeServer();
    const clock = { t: 1000 };
    const a = phone(server, clock);
    server.setOnline(false);
    // Signing up offline makes the account on this phone only.
    const account = await a.svc.signUpEmail({ name: "Ada", email: "ada@example.com", password: "correct horse" });
    await a.svc.createVenue({ name: "Offline hall", kind: "church" });
    expect(await a.svc.syncNow()).toBeNull();
    server.setOnline(true);
    // The next sign-in puts it on the server under the server's id, venues and all.
    await a.svc.signOut();
    const back = await a.svc.signInEmail({ email: "ada@example.com", password: "correct horse" });
    expect(back.id).not.toBe(account.id);
    expect(await names(a.svc)).toEqual(["Offline hall"]);
    await a.svc.syncNow();
    expect(server.count(back.id)).toBe(2);
    // Offline sign-in still works from the phone's own copy.
    await a.svc.signOut();
    server.setOnline(false);
    expect((await a.svc.signInEmail({ email: "ada@example.com", password: "correct horse" })).id).toBe(back.id);
    await expect(a.svc.signInEmail({ email: "ada@example.com", password: "wrong one!" })).rejects.toMatchObject({ code: "wrong-credentials" });
  });

  it("never lets one account see another's venues", async () => {
    const server = fakeServer();
    const clock = { t: 1000 };
    const a = phone(server, clock);
    const b = phone(server, clock);
    await a.svc.signUpEmail({ name: "Ada", email: "ada@example.com", password: "correct horse" });
    await a.svc.createVenue({ name: "Ada's", kind: "church" });
    await a.svc.syncNow();
    await b.svc.signUpEmail({ name: "Bo", email: "bo@example.com", password: "correct horse" });
    await b.svc.syncNow();
    expect(await names(b.svc)).toEqual([]);
  });

  it("deletes the server copy first, and refuses to delete with no internet", async () => {
    const server = fakeServer();
    const clock = { t: 1000 };
    const a = phone(server, clock);
    await a.svc.signUpEmail({ name: "Ada", email: "ada@example.com", password: "correct horse" });
    await a.svc.createVenue({ name: "Hall", kind: "church" });
    await a.svc.syncNow();
    server.setOnline(false);
    await expect(a.svc.deleteAccount()).rejects.toMatchObject({ code: "offline" });
    expect(await a.svc.currentAccount()).not.toBeNull();
    server.setOnline(true);
    await a.svc.deleteAccount();
    expect(server.accountIds()).toEqual([]);
    expect(await a.svc.currentAccount()).toBeNull();
  });

  it("resets a password by email and signs the phone in with the new one", async () => {
    const server = fakeServer();
    const clock = { t: 1000 };
    const a = phone(server, clock);
    await a.svc.signUpEmail({ name: "Ada", email: "ada@example.com", password: "correct horse" });
    await a.svc.signOut();
    await a.svc.requestReset("Ada@Example.com ");
    expect(server.mail).toHaveLength(1);
    await expect(a.svc.confirmReset(server.mail[0] as string, "short")).rejects.toMatchObject({ code: "weak-password" });
    await a.svc.confirmReset(server.mail[0] as string, "battery staple");
    await a.svc.signOut();
    // The phone's own copy learnt the new password too, so it works offline.
    server.setOnline(false);
    expect((await a.svc.signInEmail({ email: "ada@example.com", password: "battery staple" })).email).toBe("ada@example.com");
    server.setOnline(true);
    await expect(a.svc.confirmReset(server.mail[0] as string, "another one")).rejects.toMatchObject({ code: "reset-expired" });
  });

  it("stops syncing, and stays signed in here, when the server signed this phone out", async () => {
    const server = fakeServer();
    const clock = { t: 1000 };
    const a = phone(server, clock);
    const b = phone(server, clock);
    await a.svc.signUpEmail({ name: "Ada", email: "ada@example.com", password: "correct horse" });
    await a.svc.requestReset("ada@example.com");
    await b.svc.confirmReset(server.mail[0] as string, "battery staple");
    expect(await a.svc.syncNow()).toBeNull();
    expect(await a.svc.currentAccount()).not.toBeNull();
  });
});

describe("accounts with no server (the old path)", () => {
  it("behaves exactly as before: no sync, no reset", async () => {
    const svc = createAccountService({ store: createMemoryStore(), hash: fastHash, googleClientId: null });
    expect(svc.serverReady()).toBe(false);
    await svc.signUpEmail({ name: "Ada", email: "ada@example.com", password: "correct horse" });
    expect(await svc.syncNow()).toBeNull();
    await expect(svc.requestReset("ada@example.com")).rejects.toBeInstanceOf(AuthError);
    await svc.deleteAccount();
    expect(await svc.currentAccount()).toBeNull();
  });
});

describe("the client for the accounts server", () => {
  it("reads the address only when it is https", () => {
    expect(accountsUrl({})).toBeNull();
    expect(accountsUrl({ VITE_ACCOUNTS_URL: "http://plain.example" })).toBeNull();
    expect(accountsUrl({ VITE_ACCOUNTS_URL: " https://accounts.example/ " })).toBe("https://accounts.example");
  });

  it("sends the token as a bearer and turns refusals and lost connections into errors", async () => {
    const seen: Array<{ url: string; init: RequestInit | undefined }> = [];
    const ok = createRemote("https://a.example", async (url, init) => {
      seen.push({ url: String(url), init });
      return new Response(JSON.stringify({ rev: 3, records: [] }), { status: 200 });
    });
    expect(await ok.pull("tok", 2.7)).toEqual({ rev: 3, records: [] });
    expect(seen[0]?.url).toBe("https://a.example/v1/sync?since=2");
    expect((seen[0]?.init?.headers as Record<string, string>)["authorization"]).toBe("Bearer tok");

    const refused = createRemote("https://a.example", async () => new Response(JSON.stringify({ code: "too-many", message: "Wait." }), { status: 429 }));
    await expect(refused.signIn({ email: "a@b.cd", password: "x" })).rejects.toMatchObject({ status: 429, code: "too-many", offline: false });

    const down = createRemote("https://a.example", async () => {
      throw new TypeError("network");
    });
    await expect(down.signIn({ email: "a@b.cd", password: "x" })).rejects.toMatchObject({ offline: true });

    const html = createRemote("https://a.example", async () => new Response("<html>bad gateway</html>", { status: 502 }));
    await expect(html.pull("t", 0)).rejects.toMatchObject({ status: 502, code: "server" });
  });

  it("finds a reset token in the link and nothing else", () => {
    expect(resetTokenFrom("#reset=abcdefghijklmnopqrstuvwxyz_-0123")).toBe("abcdefghijklmnopqrstuvwxyz_-0123");
    expect(resetTokenFrom("#reset=short")).toBeNull();
    expect(resetTokenFrom("#other=abcdefghijklmnopqrstuvwxyz")).toBeNull();
    expect(resetTokenFrom("")).toBeNull();
  });

  it("keeps what it agreed with the server per account, and starts clean on bad data", () => {
    const data = new Map<string, string>();
    const storage = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
    expect(loadSyncState(storage, "a")).toEqual(emptySyncState());
    saveSyncState(storage, "a", { rev: 4, known: { "venue:v": { rev: 4, updatedAt: 9 } } });
    expect(loadSyncState(storage, "a").rev).toBe(4);
    expect(loadSyncState(storage, "b").rev).toBe(0);
    data.set("eti.sync.a", "{not json");
    expect(loadSyncState(storage, "a")).toEqual(emptySyncState());
  });
});
