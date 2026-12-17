import { describe, expect, it } from "vitest";
import { fileURLToPath } from "node:url";
import { hashPassword, verifyGoogleToken, verifyPassword, type GoogleKey } from "./crypto";
import { sqliteD1 } from "./d1-sqlite";
import { handle, MAX_ATTEMPTS, originAllowed, type Deps, type Env } from "./index";
import { checkChange, longestNumberRun, MAX_NUMBER_RUN } from "./sync";

const MIGRATION = fileURLToPath(new URL("../migrations/0001_init.sql", import.meta.url));
const ORIGIN = "https://eti.teshlabs.workers.dev";

interface Harness {
  env: Env;
  mail: Array<{ to: string; text: string }>;
  clock: { t: number };
  call(method: string, path: string, body?: unknown, token?: string, origin?: string | null): Promise<{ status: number; body: Record<string, unknown> }>;
}

function harness(extra: Partial<Env> = {}, keys: GoogleKey[] = []): Harness {
  const mail: Array<{ to: string; text: string }> = [];
  const clock = { t: Date.UTC(2026, 11, 17) };
  const env: Env = { DB: sqliteD1([MIGRATION]), ALLOWED_ORIGINS: `${ORIGIN},https://*-eti.teshlabs.workers.dev,https://localhost`, APP_URL: ORIGIN, MAIL_FROM: "Eti <a@b.cd>", RESEND_API_KEY: "test-key", ...extra };
  const deps: Deps = {
    now: () => clock.t,
    keys: async () => keys,
    sendMail: async (_env, to, _subject, text) => {
      mail.push({ to, text });
      return true;
    },
  };
  return {
    env,
    mail,
    clock,
    async call(method, path, body, token, origin = ORIGIN) {
      const headers: Record<string, string> = { "content-type": "application/json" };
      if (origin) headers["origin"] = origin;
      if (token) headers["authorization"] = `Bearer ${token}`;
      const init: RequestInit = { method, headers };
      if (body !== undefined) init.body = JSON.stringify(body);
      const response = await handle(new Request(`https://accounts.example${path}`, init), env, deps);
      const text = await response.text();
      return { status: response.status, body: text ? (JSON.parse(text) as Record<string, unknown>) : {} };
    },
  };
}

async function signedUp(h: Harness, email = "ada@example.com"): Promise<string> {
  const r = await h.call("POST", "/v1/signup", { name: "Ada", email, password: "correct horse" });
  expect(r.status).toBe(201);
  return r.body["token"] as string;
}

const venue = (id: string, name: string, extra: Record<string, unknown> = {}) => ({ id, ownerId: "x", name, kind: "church", mainWord: "Main", room: null, calibration: null, createdAt: 1, updatedAt: 2, ...extra });

describe("accounts server: sign up and sign in", () => {
  it("signs up, signs in with the same password, and refuses a wrong one with the same words as a missing account", async () => {
    const h = harness();
    const token = await signedUp(h);
    expect(token.length).toBeGreaterThan(30);
    const ok = await h.call("POST", "/v1/signin", { email: " ADA@example.com ", password: "correct horse" });
    expect(ok.status).toBe(200);
    expect((ok.body["account"] as { email: string }).email).toBe("ada@example.com");
    const wrong = await h.call("POST", "/v1/signin", { email: "ada@example.com", password: "wrong horse!" });
    const missing = await h.call("POST", "/v1/signin", { email: "nobody@example.com", password: "wrong horse!" });
    expect(wrong.status).toBe(401);
    expect(wrong.body["message"]).toBe(missing.body["message"]);
  });

  it("refuses a second account on the same email, a short password and a bad email", async () => {
    const h = harness();
    await signedUp(h);
    expect((await h.call("POST", "/v1/signup", { name: "B", email: "ada@example.com", password: "12345678" })).body["code"]).toBe("email-taken");
    expect((await h.call("POST", "/v1/signup", { name: "B", email: "b@example.com", password: "short" })).body["code"]).toBe("weak-password");
    expect((await h.call("POST", "/v1/signup", { name: "B", email: "not-an-email", password: "12345678" })).body["code"]).toBe("bad-email");
  });

  it("stores only a hash of the session token and of the password", async () => {
    const h = harness();
    const token = await signedUp(h);
    const db = (h.env.DB as ReturnType<typeof sqliteD1>).raw;
    const dump = JSON.stringify([db.prepare("SELECT * FROM sessions").all(), db.prepare("SELECT * FROM accounts").all()]);
    expect(dump).not.toContain(token);
    expect(dump).not.toContain("correct horse");
  });

  it("locks an email out after too many wrong passwords, for the window only", async () => {
    const h = harness();
    await signedUp(h);
    for (let i = 0; i < MAX_ATTEMPTS; i++) await h.call("POST", "/v1/signin", { email: "ada@example.com", password: "wrong horse!" });
    expect((await h.call("POST", "/v1/signin", { email: "ada@example.com", password: "correct horse" })).status).toBe(429);
    h.clock.t += 16 * 60_000;
    expect((await h.call("POST", "/v1/signin", { email: "ada@example.com", password: "correct horse" })).status).toBe(200);
  });

  it("signs out one phone, and deletes the account with everything it synced", async () => {
    const h = harness();
    const a = await signedUp(h);
    const b = (await h.call("POST", "/v1/signin", { email: "ada@example.com", password: "correct horse" })).body["token"] as string;
    await h.call("POST", "/v1/sync", { changes: [{ kind: "venue", id: "v1", baseRev: 0, body: venue("v1", "Hall"), updatedAt: 5 }] }, a);
    expect((await h.call("POST", "/v1/signout", {}, a)).status).toBe(200);
    expect((await h.call("GET", "/v1/sync?since=0", undefined, a)).status).toBe(401);
    expect((await h.call("GET", "/v1/sync?since=0", undefined, b)).status).toBe(200);
    expect((await h.call("DELETE", "/v1/account", undefined, b)).status).toBe(200);
    const db = (h.env.DB as ReturnType<typeof sqliteD1>).raw;
    expect(db.prepare("SELECT count(*) AS n FROM records").get()).toEqual({ n: 0 });
    expect(db.prepare("SELECT count(*) AS n FROM accounts").get()).toEqual({ n: 0 });
  });

  it("expires a session after 90 days", async () => {
    const h = harness();
    const token = await signedUp(h);
    h.clock.t += 91 * 86_400_000;
    expect((await h.call("GET", "/v1/sync", undefined, token)).status).toBe(401);
  });
});

describe("accounts server: who may call it", () => {
  it("answers the app's origins and branch previews, and refuses other pages", async () => {
    expect(originAllowed(ORIGIN, `${ORIGIN},https://*-eti.teshlabs.workers.dev`)).toBe(true);
    expect(originAllowed("https://round-4-eti.teshlabs.workers.dev", `${ORIGIN},https://*-eti.teshlabs.workers.dev`)).toBe(true);
    expect(originAllowed("https://evil.example", `${ORIGIN},https://*-eti.teshlabs.workers.dev`)).toBe(false);
    expect(originAllowed("https://a.b-eti.teshlabs.workers.dev", "https://*-eti.teshlabs.workers.dev")).toBe(false);
    const h = harness();
    expect((await h.call("POST", "/v1/signup", { name: "A", email: "a@example.com", password: "12345678" }, undefined, "https://evil.example")).status).toBe(403);
    expect((await h.call("POST", "/v1/signup", { name: "A", email: "a@example.com", password: "12345678" }, undefined, "https://localhost")).status).toBe(201);
  });
});

describe("accounts server: settings sync", () => {
  it("pulls what another phone pushed, newer than the rev it last saw", async () => {
    const h = harness();
    const token = await signedUp(h);
    const push = await h.call("POST", "/v1/sync", { changes: [{ kind: "venue", id: "v1", baseRev: 0, body: venue("v1", "Hall"), updatedAt: 5 }, { kind: "setup", id: "s1", baseRev: 0, body: { id: "s1", name: "Sunday" }, updatedAt: 6 }] }, token);
    expect(push.status).toBe(200);
    expect(push.body["rev"]).toBe(2);
    expect(push.body["conflicts"]).toEqual([]);
    const all = await h.call("GET", "/v1/sync?since=0", undefined, token);
    expect((all.body["records"] as unknown[]).length).toBe(2);
    const newer = await h.call("GET", "/v1/sync?since=1", undefined, token);
    expect((newer.body["records"] as Array<{ id: string }>).map((r) => r.id)).toEqual(["s1"]);
  });

  it("refuses a write on a copy that moved on, and returns the server copy as a conflict", async () => {
    const h = harness();
    const token = await signedUp(h);
    await h.call("POST", "/v1/sync", { changes: [{ kind: "venue", id: "v1", baseRev: 0, body: venue("v1", "Hall"), updatedAt: 5 }] }, token);
    // Phone A edits on rev 1: fine. Phone B still thinks rev 1 is current and edits too: conflict.
    expect((await h.call("POST", "/v1/sync", { changes: [{ kind: "venue", id: "v1", baseRev: 1, body: venue("v1", "Main hall"), updatedAt: 7 }] }, token)).body["conflicts"]).toEqual([]);
    const b = await h.call("POST", "/v1/sync", { changes: [{ kind: "venue", id: "v1", baseRev: 1, body: venue("v1", "Big hall"), updatedAt: 8 }] }, token);
    const conflicts = b.body["conflicts"] as Array<{ body: { name: string }; rev: number }>;
    expect(conflicts).toHaveLength(1);
    expect(conflicts[0]!.body.name).toBe("Main hall");
    expect(conflicts[0]!.rev).toBe(2);
  });

  it("keeps a delete as a marker, so other phones learn of it", async () => {
    const h = harness();
    const token = await signedUp(h);
    await h.call("POST", "/v1/sync", { changes: [{ kind: "venue", id: "v1", baseRev: 0, body: venue("v1", "Hall"), updatedAt: 5 }] }, token);
    await h.call("POST", "/v1/sync", { changes: [{ kind: "venue", id: "v1", baseRev: 1, body: null, updatedAt: 9 }] }, token);
    const all = (await h.call("GET", "/v1/sync?since=1", undefined, token)).body["records"] as Array<{ deleted: boolean; body: unknown }>;
    expect(all).toEqual([expect.objectContaining({ deleted: true, body: null })]);
  });

  it("keeps each account's settings apart", async () => {
    const h = harness();
    const a = await signedUp(h, "a@example.com");
    const b = await signedUp(h, "b@example.com");
    await h.call("POST", "/v1/sync", { changes: [{ kind: "venue", id: "v1", baseRev: 0, body: venue("v1", "A's hall"), updatedAt: 5 }] }, a);
    expect((await h.call("GET", "/v1/sync?since=0", undefined, b)).body["records"]).toEqual([]);
  });

  it("refuses anything but venues and setups, oversized records and anything that looks like audio", async () => {
    const h = harness();
    const token = await signedUp(h);
    const bad = async (change: unknown) => (await h.call("POST", "/v1/sync", { changes: [change] }, token)).status;
    expect(await bad({ kind: "recording", id: "r1", baseRev: 0, body: { id: "r1" }, updatedAt: 1 })).toBe(400);
    expect(await bad({ kind: "setup", id: "s1", baseRev: 0, body: { id: "s1", samples: new Array(48_000).fill(0.1) }, updatedAt: 1 })).toBe(400);
    expect(await bad({ kind: "setup", id: "s1", baseRev: 0, body: { id: "s1", blob: "x".repeat(300_000) }, updatedAt: 1 })).toBe(400);
    expect(await bad({ kind: "setup", id: "s1", baseRev: 0, body: { id: "other" }, updatedAt: 1 })).toBe(400);
    expect(await bad({ kind: "setup", id: "../x", baseRev: 0, body: { id: "../x" }, updatedAt: 1 })).toBe(400);
  });

  it("lets a taught band's spectra through but not a second of sound, typed arrays included", () => {
    const spectra = { id: "s1", balance: { version: 1, noisePower: new Array(31).fill(1e-6), inputs: [{ group: "keys", template: new Array(31).fill(0.2) }] } };
    expect(checkChange({ kind: "setup", id: "s1", baseRev: 0, body: spectra, updatedAt: 1 })).toBeNull();
    const asTyped = JSON.parse(JSON.stringify({ id: "s1", pcm: new Float32Array(MAX_NUMBER_RUN + 1) })) as Record<string, unknown>;
    expect(longestNumberRun(asTyped)).toBe(MAX_NUMBER_RUN + 1);
    expect(checkChange({ kind: "setup", id: "s1", baseRev: 0, body: asTyped, updatedAt: 1 })).toMatch(/audio/);
  });
});

describe("accounts server: password reset", () => {
  it("mails a link, sets the new password once, signs other phones out, and says the same for an unknown email", async () => {
    const h = harness();
    const old = await signedUp(h);
    expect((await h.call("POST", "/v1/reset/request", { email: "nobody@example.com" })).status).toBe(202);
    expect(h.mail).toHaveLength(0);
    expect((await h.call("POST", "/v1/reset/request", { email: "ada@example.com" })).status).toBe(202);
    expect(h.mail).toHaveLength(1);
    const token = /#reset=([A-Za-z0-9_-]+)/.exec(h.mail[0]!.text)![1]!;
    expect(h.mail[0]!.text).toContain(`${ORIGIN}/#reset=`);
    const done = await h.call("POST", "/v1/reset/confirm", { token, password: "new password 1" });
    expect(done.status).toBe(200);
    expect((await h.call("GET", "/v1/sync", undefined, old)).status).toBe(401);
    expect((await h.call("POST", "/v1/signin", { email: "ada@example.com", password: "new password 1" })).status).toBe(200);
    expect((await h.call("POST", "/v1/signin", { email: "ada@example.com", password: "correct horse" })).status).toBe(401);
    expect((await h.call("POST", "/v1/reset/confirm", { token, password: "again password" })).body["code"]).toBe("reset-expired");
  });

  it("lets a reset link expire after 30 minutes", async () => {
    const h = harness();
    await signedUp(h);
    await h.call("POST", "/v1/reset/request", { email: "ada@example.com" });
    const token = /#reset=([A-Za-z0-9_-]+)/.exec(h.mail[0]!.text)![1]!;
    h.clock.t += 31 * 60_000;
    expect((await h.call("POST", "/v1/reset/confirm", { token, password: "new password 1" })).status).toBe(400);
  });
});

describe("accounts server: Google sign-in", () => {
  async function signer() {
    const pair = (await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"])) as CryptoKeyPair;
    const pub = (await crypto.subtle.exportKey("jwk", pair.publicKey)) as JsonWebKey;
    const key: GoogleKey = { kid: "k1", kty: "RSA", n: pub.n as string, e: pub.e as string, alg: "RS256" };
    const b64url = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    const enc = (o: unknown) => b64url(new TextEncoder().encode(JSON.stringify(o)));
    const sign = async (claims: Record<string, unknown>, kid = "k1") => {
      const head = enc({ alg: "RS256", kid, typ: "JWT" });
      const body = enc(claims);
      const sig = new Uint8Array(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", pair.privateKey, new TextEncoder().encode(`${head}.${body}`)));
      return `${head}.${body}.${b64url(sig)}`;
    };
    return { key, sign };
  }
  const now = Math.floor(Date.UTC(2026, 11, 17) / 1000);
  const good = { iss: "https://accounts.google.com", aud: "web-id", sub: "123", email: "Ada@Example.com", email_verified: true, name: "Ada L", exp: now + 600 };

  it("accepts a token Google signed for our client, and rejects every way one can be wrong", async () => {
    const { key, sign } = await signer();
    const keys = async () => [key];
    expect(await verifyGoogleToken(await sign(good), ["web-id"], keys, now)).toEqual({ sub: "123", email: "ada@example.com", name: "Ada L" });
    expect(await verifyGoogleToken(await sign({ ...good, aud: "someone-else" }), ["web-id"], keys, now)).toBeNull();
    expect(await verifyGoogleToken(await sign({ ...good, iss: "https://evil.example" }), ["web-id"], keys, now)).toBeNull();
    expect(await verifyGoogleToken(await sign({ ...good, exp: now - 1 }), ["web-id"], keys, now)).toBeNull();
    expect(await verifyGoogleToken(await sign({ ...good, email_verified: false }), ["web-id"], keys, now)).toBeNull();
    expect(await verifyGoogleToken(await sign(good, "unknown-kid"), ["web-id"], keys, now)).toBeNull();
    const t = await sign(good);
    const tampered = t.split(".");
    tampered[1] = btoa(JSON.stringify({ ...good, email: "eve@example.com" })).replace(/=+$/, "");
    expect(await verifyGoogleToken(tampered.join("."), ["web-id"], keys, now)).toBeNull();
    expect(await verifyGoogleToken("not.a.token", ["web-id"], keys, now)).toBeNull();
  });

  it("signs in through the route, joining the email account with the same verified address", async () => {
    const { key, sign } = await signer();
    const h = harness({ GOOGLE_CLIENT_IDS: "web-id, android-id" }, [key]);
    await signedUp(h);
    const r = await h.call("POST", "/v1/google", { idToken: await sign(good) });
    expect(r.status).toBe(200);
    expect((r.body["account"] as { method: string }).method).toBe("email");
    const fresh = await h.call("POST", "/v1/google", { idToken: await sign({ ...good, email: "new@example.com" }) });
    expect((fresh.body["account"] as { method: string; name: string })).toMatchObject({ method: "google", name: "Ada L" });
  });

  it("says Google is being set up when no client id is configured", async () => {
    const h = harness();
    expect((await h.call("POST", "/v1/google", { idToken: "x.y.z" })).body["code"]).toBe("google-unavailable");
  });
});

describe("server passwords", () => {
  it("verifies its own hash and nothing else", async () => {
    const stored = await hashPassword("correct horse", 1000);
    expect(await verifyPassword("correct horse", stored)).toBe(true);
    expect(await verifyPassword("correct horsf", stored)).toBe(false);
  });
});

describe("accounts server: schema on first use", () => {
  it("matches the migration file, so the two never drift", async () => {
    const { readFileSync } = await import("node:fs");
    const { schemaStatements, SCHEMA } = await import("./schema");
    expect(schemaStatements(readFileSync(MIGRATION, "utf8"))).toEqual(schemaStatements(SCHEMA));
    expect(schemaStatements().length).toBe(7);
  });

  it("makes the tables on an empty database, and running it again changes nothing", async () => {
    const { ensureSchema } = await import("./index");
    const { schemaStatements } = await import("./schema");
    const empty = sqliteD1([]);
    await ensureSchema(empty);
    // The per-start guard means a second call does no work; run the statements again by hand to prove they are safe twice.
    await empty.batch(schemaStatements().map((s) => empty.prepare(s)));
    const tables = empty.raw.prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name").all() as Array<{ name: string }>;
    expect(tables.map((t) => t.name)).toEqual(["accounts", "attempts", "records", "resets", "sessions"]);
  });
});

describe("accounts server: reset with no mail service", () => {
  it("says resetting is not switched on, the same for every email", async () => {
    for (const extra of [{ RESEND_API_KEY: "" }, { MAIL_FROM: "Etí <no-reply@example.invalid>" }]) {
      const h = harness(extra);
      await signedUp(h);
      for (const email of ["ada@example.com", "nobody@example.com"]) {
        const r = await h.call("POST", "/v1/reset/request", { email });
        expect(r.status).toBe(503);
        expect(r.body["code"]).toBe("mail-unavailable");
      }
      expect(h.mail).toHaveLength(0);
    }
  });
});
