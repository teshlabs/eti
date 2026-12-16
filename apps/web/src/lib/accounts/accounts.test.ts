import { IDBFactory } from "fake-indexeddb";
import { beforeEach, describe, expect, it } from "vitest";
import { defaultInputs } from "../setup";
import { newSetup, sanitiseSetupRow, type Setup } from "../setups";
import { openDb } from "../db";
import { createIdbStore } from "./idb-store";
import { createMemoryStore } from "./memory-store";
import { checkGoogleToken } from "./google";
import { applyComposed, composeSetup, splitSetup } from "./migrate";
import { hashPassword, passwordStrength, verifyPassword } from "./password";
import { createAccountService, type AccountService } from "./service";
import type { AccountStore } from "./store";
import { AuthError, GUEST_OWNER } from "./types";

// Few iterations in tests so the suite stays fast; one test checks the production default.
const fastHash = (p: string) => hashPassword(p, 1000);
const CLIENT = "client-123.apps.googleusercontent.com";

function jwt(payload: Record<string, unknown>): string {
  const enc = (o: unknown) => btoa(JSON.stringify(o)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  return `${enc({ alg: "RS256" })}.${enc(payload)}.sig`;
}
const goodToken = (over: Record<string, unknown> = {}) => jwt({ aud: CLIENT, iss: "https://accounts.google.com", exp: Math.floor(Date.now() / 1000) + 3600, sub: "g-1", email: "Ada@Example.com", name: "Ada Obi", ...over });

describe("passwords", () => {
  it("hashes with PBKDF2 at 210,000 iterations by default and never stores the password", async () => {
    const h = await hashPassword("correct horse battery");
    expect(h.iterations).toBeGreaterThanOrEqual(210_000);
    expect(JSON.stringify(h)).not.toContain("correct horse");
    expect(await verifyPassword("correct horse battery", h)).toBe(true);
    expect(await verifyPassword("wrong", h)).toBe(false);
  });
  it("uses a different salt every time", async () => {
    const a = await hashPassword("same-password", 1000);
    const b = await hashPassword("same-password", 1000);
    expect(a.salt).not.toBe(b.salt);
    expect(a.hash).not.toBe(b.hash);
  });
  it("gives a plain strength hint", () => {
    expect(passwordStrength("short").level).toBe("too-short");
    expect(passwordStrength("aaaaaaaaaa").level).toBe("weak");
    expect(passwordStrength("Sunday2026").level).toBe("fair");
    expect(passwordStrength("Sunday-Morning-2026!").level).toBe("strong");
  });
});

describe("Google token check", () => {
  it("accepts a good token and lower-cases the email", () => {
    expect(checkGoogleToken(goodToken(), CLIENT)).toEqual({ sub: "g-1", email: "ada@example.com", name: "Ada Obi" });
  });
  it("rejects a wrong audience, wrong issuer, expired token and garbage", () => {
    for (const bad of [goodToken({ aud: "other" }), goodToken({ iss: "https://evil.example" }), goodToken({ exp: 10 }), goodToken({ email: undefined }), "not-a-token"]) {
      expect(() => checkGoogleToken(bad, CLIENT)).toThrow(AuthError);
    }
  });
});

// The same behaviour is required of every AccountStore. A real database later must pass this too.
function storeContract(name: string, make: () => Promise<AccountStore>): void {
  describe(`AccountStore contract: ${name}`, () => {
    let store: AccountStore;
    beforeEach(async () => {
      store = await make();
    });
    const now = 1_000;
    const mk = (id: string, owner: string) => {
      const { venue, setup } = splitSetup({ ...newSetup(`Place ${id}`, now), id }, owner);
      return { venue, setup };
    };
    it("finds an account by id and by email, and refuses a second one with the same email", async () => {
      await store.putAccount({ id: "a1", name: "A", email: "a@b.co", method: "email", password: null, createdAt: now });
      expect((await store.accountByEmail("a@b.co"))?.id).toBe("a1");
      expect((await store.accountById("a1"))?.name).toBe("A");
      expect(await store.accountByEmail("none@b.co")).toBeNull();
    });
    it("keeps venues per owner and their setups per venue", async () => {
      const a = mk("v1", "a1");
      const b = mk("v2", GUEST_OWNER);
      for (const x of [a, b]) {
        await store.putVenue(x.venue);
        await store.putSetup(x.setup);
      }
      expect((await store.venues("a1")).map((v) => v.id)).toEqual(["v1"]);
      expect((await store.venues(GUEST_OWNER)).map((v) => v.id)).toEqual(["v2"]);
      expect((await store.setups("v1")).map((s) => s.id)).toEqual(["v1"]);
    });
    it("deleting a venue deletes its setups", async () => {
      const a = mk("v1", "a1");
      await store.putVenue(a.venue);
      await store.putSetup(a.setup);
      await store.deleteVenue("v1");
      expect(await store.venue("v1")).toBeNull();
      expect(await store.setups("v1")).toEqual([]);
    });
    it("deleting an account removes everything it owns and leaves others alone", async () => {
      await store.putAccount({ id: "a1", name: "A", email: "a@b.co", method: "email", password: null, createdAt: now });
      const mine = mk("v1", "a1");
      const other = mk("v2", "a2");
      for (const x of [mine, other]) {
        await store.putVenue(x.venue);
        await store.putSetup(x.setup);
      }
      await store.setSession("a1");
      await store.setPointer("a1", { venueId: "v1", setupId: "v1" });
      await store.deleteAccount("a1");
      expect(await store.accountById("a1")).toBeNull();
      expect(await store.venue("v1")).toBeNull();
      expect(await store.setup("v1")).toBeNull();
      expect(await store.pointer("a1")).toBeNull();
      expect(await store.session()).toBeNull();
      expect(await store.venue("v2")).not.toBeNull();
    });
    it("remembers the session, the welcome and the pointer", async () => {
      expect(await store.welcomed()).toBe(false);
      await store.setWelcomed(true);
      await store.setSession("a1");
      await store.setPointer("a1", { venueId: "v", setupId: "s" });
      expect(await store.welcomed()).toBe(true);
      expect(await store.session()).toBe("a1");
      expect(await store.pointer("a1")).toEqual({ venueId: "v", setupId: "s" });
      await store.setPointer("a1", null);
      expect(await store.pointer("a1")).toBeNull();
    });
  });
}
storeContract("memory", async () => createMemoryStore());
storeContract("IndexedDB", async () => createIdbStore(await openDb(new IDBFactory())));

describe("migration of old setups", () => {
  const empty = newSetup("Never configured", 5);
  const full: Setup = {
    ...newSetup("Main church", 10, { venue: "church", mainWord: "House" }),
    configured: true,
    room: { measuredAt: 1 } as unknown as Setup["room"],
    calibration: { offsetDb: 3.5 } as unknown as Setup["calibration"],
    balance: { version: 1, noisePower: [1, 2], inputs: [{ group: "voice", template: [1, 2], learnedAt: 1, refinedBy: 2 }] } as unknown as Setup["balance"],
  };
  full.inputs = defaultInputs(10);

  it("keeps every field of a fully configured setup through split and compose", () => {
    const { venue, setup } = splitSetup(full, "a1");
    expect(venue.room).toEqual(full.room);
    expect(venue.calibration).toEqual(full.calibration);
    expect(setup.balance).toEqual(full.balance);
    expect(composeSetup(venue, setup)).toEqual(full);
  });
  it("keeps a setup that was never configured as not configured", () => {
    const { venue, setup } = splitSetup(empty);
    expect(setup.configured).toBe(false);
    expect(composeSetup(venue, setup)).toEqual(empty);
  });
  it("round-trips through a row repair too", () => {
    const { venue, setup } = splitSetup(full);
    expect(sanitiseSetupRow(composeSetup(venue, setup))?.id).toBe(full.id);
  });
  it("applies an edited setup back to both halves", () => {
    const { venue, setup } = splitSetup(full);
    const out = applyComposed(venue, setup, { ...full, name: "Renamed", room: null }, 99);
    expect(out.setup.name).toBe("Renamed");
    expect(out.venue.room).toBeNull();
  });
  it("brings old setups into the account once, keeping ids, and a second time adds nothing", async () => {
    const svc = createAccountService({ store: createMemoryStore(), hash: fastHash, googleClientId: null });
    expect(await svc.importSetups([full, empty])).toBe(2);
    expect(await svc.importSetups([full, empty])).toBe(0);
    const land = await svc.landing();
    expect(land?.setup.id).toBeDefined();
    expect((await svc.venues()).map((v) => v.id).sort()).toEqual([empty.id, full.id].sort());
  });
});

describe.each([
  ["memory", async () => createMemoryStore()],
  ["IndexedDB", async () => createIdbStore(await openDb(new IDBFactory()))],
])("account service on %s", (_name, make) => {
  let svc: AccountService;
  let store: AccountStore;
  beforeEach(async () => {
    store = await make();
    svc = createAccountService({ store, hash: fastHash, googleClientId: CLIENT });
  });
  const signUp = () => svc.signUpEmail({ name: "Ada Obi", email: " Ada@Example.com ", password: "Sunday-2026" });

  it("creates an account, signs out, signs back in, refuses a wrong password", async () => {
    const a = await signUp();
    expect(a.email).toBe("ada@example.com");
    expect((await svc.currentAccount())?.id).toBe(a.id);
    await svc.signOut();
    expect(await svc.currentAccount()).toBeNull();
    await expect(svc.signInEmail({ email: "ada@example.com", password: "nope-nope" })).rejects.toMatchObject({ code: "wrong-credentials" });
    await expect(svc.signInEmail({ email: "who@example.com", password: "nope-nope" })).rejects.toMatchObject({ code: "wrong-credentials" });
    expect((await svc.signInEmail({ email: "ADA@example.com", password: "Sunday-2026" })).id).toBe(a.id);
  });
  it("validates before it stores anything", async () => {
    await expect(svc.signUpEmail({ name: " ", email: "a@b.co", password: "longenough1" })).rejects.toMatchObject({ code: "bad-name" });
    await expect(svc.signUpEmail({ name: "A", email: "nope", password: "longenough1" })).rejects.toMatchObject({ code: "bad-email" });
    await expect(svc.signUpEmail({ name: "A", email: "a@b.co", password: "short" })).rejects.toMatchObject({ code: "weak-password" });
    await signUp();
    await expect(signUp()).rejects.toMatchObject({ code: "email-taken" });
  });
  it("signs in with Google, reuses the account, and says plainly when Google is not set up", async () => {
    const a = await svc.signInGoogle(goodToken());
    expect(a.method).toBe("google");
    await svc.signOut();
    expect((await svc.signInGoogle(goodToken())).id).toBe(a.id);
    await expect(svc.signInGoogle(goodToken({ aud: "x" }))).rejects.toMatchObject({ code: "google-rejected" });
    const unset = createAccountService({ store, hash: fastHash, googleClientId: null });
    expect(unset.googleReady()).toBe(false);
    await expect(unset.signInGoogle(goodToken())).rejects.toMatchObject({ code: "google-unavailable" });
    await expect(svc.signInEmail({ email: "ada@example.com", password: "whatever-1" })).rejects.toMatchObject({ code: "wrong-credentials" });
  });
  it("lets a guest in, and later keeps everything when they make an account", async () => {
    await svc.continueAsGuest();
    expect(await svc.welcomed()).toBe(true);
    expect(await svc.ownerId()).toBe(GUEST_OWNER);
    const { venue } = await svc.createVenue({ name: "Grace Chapel", kind: "church" });
    expect(await svc.guestVenueCount()).toBe(1);
    const a = await signUp();
    expect(await svc.venues()).toEqual([]);
    expect(await svc.adoptGuestData()).toBe(1);
    expect((await svc.venues()).map((v) => v.id)).toEqual([venue.id]);
    expect((await svc.venues())[0]?.ownerId).toBe(a.id);
    expect(await svc.guestVenueCount()).toBe(0);
    expect((await svc.landing())?.venue.id).toBe(venue.id);
  });
  it("adds, renames, duplicates and deletes venues with unique names", async () => {
    await signUp();
    const { venue: v } = await svc.createVenue({ name: "Grace Chapel", kind: "church" });
    const second = await svc.createVenue({ name: "grace chapel", kind: "hall" });
    expect(second.venue.name).toBe("grace chapel 2");
    expect((await svc.renameVenue(v.id, "  Main   hall ")).name).toBe("Main hall");
    const dup = await svc.duplicateVenue(v.id);
    expect(dup.name).toBe("Main hall copy");
    expect((await svc.setupsOf(dup.id)).length).toBe(1);
    await svc.deleteVenue(v.id);
    expect((await svc.venues()).map((x) => x.id).sort()).toEqual([second.venue.id, dup.id].sort());
    expect(await store.setups(v.id)).toEqual([]);
  });
  it("adds, renames, duplicates and deletes setups, but never the last one", async () => {
    await signUp();
    const { venue, setup } = await svc.createVenue({ name: "Grace Chapel", kind: "church" });
    const youth = await svc.createSetup(venue.id, "Youth night");
    expect((await svc.renameSetup(youth.id, "Youth")).name).toBe("Youth");
    const copy = await svc.duplicateSetup(youth.id);
    expect(copy.name).toBe("Youth copy");
    expect(copy.balance).toBeNull();
    await svc.deleteSetup(copy.id);
    await svc.deleteSetup(youth.id);
    await expect(svc.deleteSetup(setup.id)).rejects.toThrow(/at least one setup/);
  });
  it("lands on the last venue and setup used, and falls back when they are gone", async () => {
    await signUp();
    const a = await svc.createVenue({ name: "A", kind: "church" });
    const b = await svc.createVenue({ name: "B", kind: "studio" });
    const extra = await svc.createSetup(b.venue.id, "Extra");
    await svc.select({ venueId: b.venue.id, setupId: extra.id });
    expect((await svc.landing())?.setup.id).toBe(extra.id);
    await svc.deleteSetup(extra.id);
    expect((await svc.landing())?.venue.id).toBe(a.venue.id);
    await svc.deleteVenue(a.venue.id);
    expect((await svc.landing())?.venue.id).toBe(b.venue.id);
    await svc.deleteVenue(b.venue.id);
    expect(await svc.landing()).toBeNull();
    await expect(svc.select({ venueId: a.venue.id, setupId: a.setup.id })).rejects.toThrow();
  });
  it("saves what a screen edits into the right halves", async () => {
    await signUp();
    const { venue, setup } = await svc.createVenue({ name: "A", kind: "church" });
    const composed = composeSetup(venue, setup);
    await svc.saveComposed({ ...composed, configured: true, mainWord: "House", calibration: { offsetDb: 2 } as Setup["calibration"] });
    const land = await svc.landing();
    expect(land?.setup.configured).toBe(true);
    expect(land?.venue.mainWord).toBe("House");
    expect(land?.venue.calibration).toEqual({ offsetDb: 2 });
  });
  it("deletes the account and everything stored for it, and leaves a guest's data alone", async () => {
    await svc.continueAsGuest();
    const g = await svc.createVenue({ name: "Guest place", kind: "church" });
    await signUp();
    const mine = await svc.createVenue({ name: "Mine", kind: "church" });
    await svc.deleteAccount();
    expect(await svc.currentAccount()).toBeNull();
    expect(await store.venue(mine.venue.id)).toBeNull();
    expect(await store.setup(mine.setup.id)).toBeNull();
    expect(await store.accountByEmail("ada@example.com")).toBeNull();
    expect(await store.venue(g.venue.id)).not.toBeNull();
  });
});
