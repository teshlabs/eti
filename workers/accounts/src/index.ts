import { googleKeys, hashPassword, newId, newToken, tokenHash, verifyGoogleToken, verifyPassword, type KeySource } from "./crypto";
import { schemaStatements } from "./schema";
import { checkChange, MAX_CHANGES, type Change, type ServerRecord } from "./sync";

/**
 * Etí accounts on Cloudflare D1: sign up, sign in (email or Google), sign out, delete, password reset
 * by email, and the settings sync (venues and setups only, never audio). Every route answers JSON.
 * The app keeps working with no server at all; this Worker only adds the same account on every phone.
 */

// The parts of D1 used here, so the handler runs against a SQLite stand-in in tests.
export interface D1Statement {
  bind(...values: unknown[]): D1Statement;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
  run(): Promise<unknown>;
}
export interface D1Like {
  prepare(sql: string): D1Statement;
  batch(statements: D1Statement[]): Promise<unknown[]>;
}

export interface Env {
  DB: D1Like;
  /** Comma-separated origins; a * matches one run of letters, digits and dashes (branch previews). */
  ALLOWED_ORIGINS?: string;
  APP_URL?: string;
  MAIL_FROM?: string;
  /** Secret. Comma-separated: the web client id, plus any other that may be the token's audience. */
  GOOGLE_CLIENT_IDS?: string;
  /** Secret. Without it (or a real MAIL_FROM) reset requests answer 503 mail-unavailable. */
  RESEND_API_KEY?: string;
}

export interface Deps {
  now: () => number;
  keys: KeySource;
  /** Sends the reset mail; returns false when nothing could be sent. */
  sendMail: (env: Env, to: string, subject: string, text: string) => Promise<boolean>;
}

export const SESSION_DAYS = 90;
export const RESET_MINUTES = 30;
export const MIN_PASSWORD_LENGTH = 8;
/** At most this many failed tries per key in the window, then the key waits for the window to pass. */
export const MAX_ATTEMPTS = 10;
export const ATTEMPT_WINDOW_MS = 15 * 60_000;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const DAY_MS = 86_400_000;

interface AccountRow {
  id: string;
  email: string;
  name: string;
  method: "email" | "google";
  pw_salt: string | null;
  pw_hash: string | null;
  pw_iterations: number | null;
  rev: number;
}

class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export function originAllowed(origin: string | null, allowed: string | undefined): boolean {
  if (!origin || !allowed) return false;
  return allowed
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .some((pattern) => {
      if (!pattern.includes("*")) return pattern === origin;
      const re = new RegExp("^" + pattern.split("*").map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("[a-z0-9-]+") + "$");
      return re.test(origin);
    });
}

function cors(request: Request, env: Env): Record<string, string> {
  const origin = request.headers.get("origin");
  if (!originAllowed(origin, env.ALLOWED_ORIGINS)) return {};
  return {
    "access-control-allow-origin": origin as string,
    "access-control-allow-methods": "GET, POST, DELETE, OPTIONS",
    "access-control-allow-headers": "content-type, authorization",
    "access-control-max-age": "600",
    vary: "origin",
  };
}

const json = (body: unknown, status: number, headers: Record<string, string>): Response =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store", ...headers } });

const publicAccount = (a: AccountRow): { id: string; name: string; email: string; method: string } => ({ id: a.id, name: a.name, email: a.email, method: a.method });

async function readJson(request: Request): Promise<Record<string, unknown>> {
  const length = Number(request.headers.get("content-length") ?? "0");
  if (length > 4 * 1024 * 1024) throw new HttpError(413, "too-large", "That is too much to send at once.");
  try {
    const body = (await request.json()) as unknown;
    if (!body || typeof body !== "object" || Array.isArray(body)) throw new Error("not an object");
    return body as Record<string, unknown>;
  } catch {
    throw new HttpError(400, "bad-request", "The request could not be read.");
  }
}

const str = (v: unknown): string => (typeof v === "string" ? v : "");
const cleanEmail = (raw: unknown): string => str(raw).trim().toLowerCase();

/** Counts a failed try for a key; throws once the key is over the limit for this window. */
async function guard(env: Env, key: string, now: number, count: boolean): Promise<void> {
  const row = await env.DB.prepare("SELECT count, window_start FROM attempts WHERE key = ?").bind(key).first<{ count: number; window_start: number }>();
  const fresh = !row || now - row.window_start > ATTEMPT_WINDOW_MS;
  const current = fresh ? 0 : row.count;
  if (current >= MAX_ATTEMPTS) throw new HttpError(429, "too-many", "Too many tries. Wait a quarter of an hour and try again.");
  if (!count) return;
  await env.DB.prepare("INSERT INTO attempts (key, count, window_start) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET count = excluded.count, window_start = excluded.window_start")
    .bind(key, current + 1, fresh ? now : row.window_start)
    .run();
}

async function startSession(env: Env, account: AccountRow, now: number): Promise<{ token: string; account: ReturnType<typeof publicAccount> }> {
  const token = newToken();
  await env.DB.prepare("INSERT INTO sessions (token_hash, account_id, created_at, expires_at) VALUES (?, ?, ?, ?)")
    .bind(await tokenHash(token), account.id, now, now + SESSION_DAYS * DAY_MS)
    .run();
  return { token, account: publicAccount(account) };
}

async function signedIn(request: Request, env: Env, now: number): Promise<{ account: AccountRow; hash: string }> {
  const header = request.headers.get("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!token) throw new HttpError(401, "signed-out", "Sign in again.");
  const hash = await tokenHash(token);
  const account = await env.DB.prepare("SELECT a.* FROM sessions s JOIN accounts a ON a.id = s.account_id WHERE s.token_hash = ? AND s.expires_at > ?").bind(hash, now).first<AccountRow>();
  if (!account) throw new HttpError(401, "signed-out", "Sign in again.");
  return { account, hash };
}

function checkPassword(password: string): void {
  if (password.length < MIN_PASSWORD_LENGTH) throw new HttpError(400, "weak-password", `Use at least ${MIN_PASSWORD_LENGTH} characters for the password.`);
  if (password.length > 1024) throw new HttpError(400, "weak-password", "That password is too long.");
}

async function signUp(request: Request, env: Env, deps: Deps) {
  const body = await readJson(request);
  const name = str(body["name"]).trim().replace(/\s+/g, " ").slice(0, 60);
  const email = cleanEmail(body["email"]);
  const password = str(body["password"]);
  if (!name) throw new HttpError(400, "bad-name", "Tell us what to call you.");
  if (!EMAIL_PATTERN.test(email) || email.length > 254) throw new HttpError(400, "bad-email", "That email address does not look right.");
  checkPassword(password);
  const now = deps.now();
  await guard(env, `signup:${request.headers.get("cf-connecting-ip") ?? "?"}`, now, true);
  if (await env.DB.prepare("SELECT id FROM accounts WHERE email = ?").bind(email).first()) throw new HttpError(409, "email-taken", "There is already an account with that email. Sign in instead.");
  const pw = await hashPassword(password);
  const account: AccountRow = { id: newId("a"), email, name, method: "email", pw_salt: pw.salt, pw_hash: pw.hash, pw_iterations: pw.iterations, rev: 0 };
  await env.DB.prepare("INSERT INTO accounts (id, email, name, method, pw_salt, pw_hash, pw_iterations, created_at, rev) VALUES (?, ?, ?, 'email', ?, ?, ?, ?, 0)")
    .bind(account.id, email, name, pw.salt, pw.hash, pw.iterations, now)
    .run();
  return { status: 201, body: await startSession(env, account, now) };
}

async function signIn(request: Request, env: Env, deps: Deps) {
  const body = await readJson(request);
  const email = cleanEmail(body["email"]);
  const password = str(body["password"]);
  const now = deps.now();
  const key = `signin:${email}`;
  await guard(env, key, now, false);
  // One message for a missing account and a wrong password, so the form does not reveal which emails exist.
  const wrong = new HttpError(401, "wrong-credentials", "That email and password do not match.");
  const account = await env.DB.prepare("SELECT * FROM accounts WHERE email = ?").bind(email).first<AccountRow>();
  if (!account || !account.pw_hash || !account.pw_salt || !account.pw_iterations) {
    await guard(env, key, now, true);
    if (account?.method === "google") throw new HttpError(401, "wrong-credentials", "That account signs in with Google. Use the Google button.");
    throw wrong;
  }
  if (!(await verifyPassword(password, { salt: account.pw_salt, hash: account.pw_hash, iterations: account.pw_iterations }))) {
    await guard(env, key, now, true);
    throw wrong;
  }
  return { status: 200, body: await startSession(env, account, now) };
}

async function google(request: Request, env: Env, deps: Deps) {
  const body = await readJson(request);
  const ids = (env.GOOGLE_CLIENT_IDS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  if (ids.length === 0) throw new HttpError(503, "google-unavailable", "Google sign-in is being set up. Use email for now.");
  const now = deps.now();
  const profile = await verifyGoogleToken(str(body["idToken"]), ids, deps.keys, Math.floor(now / 1000));
  if (!profile) throw new HttpError(401, "google-rejected", "Google did not confirm that sign-in. Try again.");
  // Google has verified the email, so an email account with the same address is the same person.
  let account = await env.DB.prepare("SELECT * FROM accounts WHERE email = ?").bind(profile.email).first<AccountRow>();
  if (!account) {
    account = { id: newId("a"), email: profile.email, name: profile.name.slice(0, 60), method: "google", pw_salt: null, pw_hash: null, pw_iterations: null, rev: 0 };
    await env.DB.prepare("INSERT INTO accounts (id, email, name, method, created_at, rev) VALUES (?, ?, ?, 'google', ?, 0)").bind(account.id, account.email, account.name, now).run();
  }
  return { status: 200, body: await startSession(env, account, now) };
}

async function signOut(request: Request, env: Env, deps: Deps) {
  const { hash } = await signedIn(request, env, deps.now());
  await env.DB.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(hash).run();
  return { status: 200, body: { ok: true } };
}

async function deleteAccount(request: Request, env: Env, deps: Deps) {
  const { account } = await signedIn(request, env, deps.now());
  // Children first, so it works whether or not foreign keys cascade.
  await env.DB.batch([
    env.DB.prepare("DELETE FROM records WHERE account_id = ?").bind(account.id),
    env.DB.prepare("DELETE FROM sessions WHERE account_id = ?").bind(account.id),
    env.DB.prepare("DELETE FROM resets WHERE account_id = ?").bind(account.id),
    env.DB.prepare("DELETE FROM accounts WHERE id = ?").bind(account.id),
  ]);
  return { status: 200, body: { ok: true } };
}

interface RecordRow {
  kind: "venue" | "setup";
  id: string;
  body: string | null;
  deleted: number;
  rev: number;
  updated_at: number;
}
const toRecord = (r: RecordRow): ServerRecord => ({ kind: r.kind, id: r.id, body: r.body === null ? null : (JSON.parse(r.body) as Record<string, unknown>), deleted: r.deleted === 1, rev: r.rev, updatedAt: r.updated_at });

async function pull(request: Request, env: Env, deps: Deps) {
  const { account } = await signedIn(request, env, deps.now());
  const since = Math.max(0, Math.floor(Number(new URL(request.url).searchParams.get("since") ?? "0")) || 0);
  const rows = await env.DB.prepare("SELECT kind, id, body, deleted, rev, updated_at FROM records WHERE account_id = ? AND rev > ? ORDER BY rev").bind(account.id, since).all<RecordRow>();
  return { status: 200, body: { rev: account.rev, records: rows.results.map(toRecord) } };
}

async function push(request: Request, env: Env, deps: Deps) {
  const now = deps.now();
  const { account } = await signedIn(request, env, now);
  const body = await readJson(request);
  const changes = body["changes"];
  if (!Array.isArray(changes) || changes.length > MAX_CHANGES) throw new HttpError(400, "bad-request", `Send between 0 and ${MAX_CHANGES} changes.`);
  for (const c of changes) {
    const why = checkChange(c);
    if (why) throw new HttpError(400, "bad-change", `A change was refused: ${why}.`);
  }
  let rev = account.rev;
  const applied: Array<{ kind: string; id: string; rev: number }> = [];
  const conflicts: ServerRecord[] = [];
  for (const change of changes as Change[]) {
    const current = await env.DB.prepare("SELECT kind, id, body, deleted, rev, updated_at FROM records WHERE account_id = ? AND kind = ? AND id = ?").bind(account.id, change.kind, change.id).first<RecordRow>();
    if (current && current.rev > change.baseRev) {
      conflicts.push(toRecord(current));
      continue;
    }
    // Deleting something the server never had needs no row.
    if (!current && change.body === null) continue;
    rev += 1;
    // The rev is raised and the record written together, and only if no other write raised it first.
    const results = await env.DB.batch([
      env.DB.prepare("UPDATE accounts SET rev = ? WHERE id = ? AND rev = ?").bind(rev, account.id, rev - 1),
      env.DB.prepare(
        "INSERT INTO records (account_id, kind, id, body, deleted, rev, updated_at) SELECT ?, ?, ?, ?, ?, ?, ? WHERE (SELECT rev FROM accounts WHERE id = ?) = ? " +
          "ON CONFLICT(account_id, kind, id) DO UPDATE SET body = excluded.body, deleted = excluded.deleted, rev = excluded.rev, updated_at = excluded.updated_at",
      ).bind(account.id, change.kind, change.id, change.body === null ? null : JSON.stringify(change.body), change.body === null ? 1 : 0, rev, Math.floor(change.updatedAt), account.id, rev),
    ]);
    const changed = (results[0] as { meta?: { changes?: number } } | undefined)?.meta?.changes;
    if (changed === 0) throw new HttpError(409, "busy", "Another phone is saving at the same moment. Try again.");
    applied.push({ kind: change.kind, id: change.id, rev });
  }
  return { status: 200, body: { rev, applied, conflicts } };
}

async function requestReset(request: Request, env: Env, deps: Deps) {
  // With no mail service set up there is nothing to send, and saying so is better than a link that never comes.
  // The answer depends only on the server's setup, never on the email, so it still tells nobody who has an account.
  if (!env.RESEND_API_KEY || !env.MAIL_FROM || env.MAIL_FROM.includes("example.invalid")) {
    throw new HttpError(503, "mail-unavailable", "Resetting by email is not switched on yet. Sign in with Google if you used it, or ask Tesh Labs for help.");
  }
  const body = await readJson(request);
  const email = cleanEmail(body["email"]);
  const now = deps.now();
  await guard(env, `reset:${email}`, now, true);
  const account = await env.DB.prepare("SELECT * FROM accounts WHERE email = ?").bind(email).first<AccountRow>();
  // The same answer whether or not the account exists, so this cannot be used to find out who has one.
  if (account && account.method === "email") {
    const token = newToken();
    await env.DB.prepare("INSERT INTO resets (token_hash, account_id, expires_at) VALUES (?, ?, ?)").bind(await tokenHash(token), account.id, now + RESET_MINUTES * 60_000).run();
    const link = `${(env.APP_URL ?? "").replace(/\/$/, "")}/#reset=${token}`;
    await deps.sendMail(
      env,
      account.email,
      "Reset your Etí password",
      `Hi ${account.name},\n\nSomeone asked to reset the password for your Etí account. If it was you, open this link within ${RESET_MINUTES} minutes:\n\n${link}\n\nIf it was not you, ignore this mail. Your password stays the same.\n`,
    );
  }
  return { status: 202, body: { ok: true } };
}

async function confirmReset(request: Request, env: Env, deps: Deps) {
  const body = await readJson(request);
  const token = str(body["token"]);
  const password = str(body["password"]);
  checkPassword(password);
  const now = deps.now();
  const hash = await tokenHash(token);
  const reset = await env.DB.prepare("SELECT account_id FROM resets WHERE token_hash = ? AND used = 0 AND expires_at > ?").bind(hash, now).first<{ account_id: string }>();
  if (!reset) throw new HttpError(400, "reset-expired", "That reset link has expired or was used. Ask for a new one.");
  const pw = await hashPassword(password);
  // A new password signs every phone out, then signs this one in.
  await env.DB.batch([
    env.DB.prepare("UPDATE resets SET used = 1 WHERE token_hash = ?").bind(hash),
    env.DB.prepare("UPDATE accounts SET pw_salt = ?, pw_hash = ?, pw_iterations = ? WHERE id = ?").bind(pw.salt, pw.hash, pw.iterations, reset.account_id),
    env.DB.prepare("DELETE FROM sessions WHERE account_id = ?").bind(reset.account_id),
    env.DB.prepare("DELETE FROM attempts WHERE key = (SELECT 'signin:' || email FROM accounts WHERE id = ?)").bind(reset.account_id),
  ]);
  const account = await env.DB.prepare("SELECT * FROM accounts WHERE id = ?").bind(reset.account_id).first<AccountRow>();
  if (!account) throw new HttpError(400, "reset-expired", "That account no longer exists.");
  return { status: 200, body: await startSession(env, account, now) };
}

/** Sends through Resend's HTTP API when a key is set. Never throws: a mail that fails is logged and the answer is the same. */
export async function sendWithResend(env: Env, to: string, subject: string, text: string): Promise<boolean> {
  if (!env.RESEND_API_KEY || !env.MAIL_FROM) return false;
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, "content-type": "application/json" },
      body: JSON.stringify({ from: env.MAIL_FROM, to: [to], subject, text }),
    });
    return response.ok;
  } catch {
    return false;
  }
}

type Route = (request: Request, env: Env, deps: Deps) => Promise<{ status: number; body: unknown }>;
const ROUTES: Record<string, Route> = {
  "POST /v1/signup": signUp,
  "POST /v1/signin": signIn,
  "POST /v1/google": google,
  "POST /v1/signout": signOut,
  "DELETE /v1/account": deleteAccount,
  "GET /v1/sync": pull,
  "POST /v1/sync": push,
  "POST /v1/reset/request": requestReset,
  "POST /v1/reset/confirm": confirmReset,
};

export async function handle(request: Request, env: Env, deps: Deps): Promise<Response> {
  const headers = cors(request, env);
  if (request.method === "OPTIONS") return new Response(null, { status: headers["access-control-allow-origin"] ? 204 : 403, headers });
  // A page from another site may not use this API; the app's own origins and non-browser callers may.
  const origin = request.headers.get("origin");
  if (origin && !headers["access-control-allow-origin"]) return json({ code: "origin", message: "Not allowed from this page." }, 403, {});
  const route = ROUTES[`${request.method} ${new URL(request.url).pathname}`];
  if (!route) return json({ code: "not-found", message: "Not found." }, 404, headers);
  try {
    const { status, body } = await route(request, env, deps);
    return json(body, status, headers);
  } catch (error) {
    if (error instanceof HttpError) return json({ code: error.code, message: error.message }, error.status, headers);
    return json({ code: "server", message: "Something went wrong on the server. Your settings on this phone are safe." }, 500, headers);
  }
}

let schemaReady: Promise<void> | null = null;

/** Makes the tables if they are missing, once per Worker start. A failure is retried on the next request. */
export function ensureSchema(db: D1Like): Promise<void> {
  schemaReady ??= db
    .batch(schemaStatements().map((sql) => db.prepare(sql)))
    .then(() => undefined)
    .catch((error: unknown) => {
      schemaReady = null;
      throw error;
    });
  return schemaReady;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    try {
      await ensureSchema(env.DB);
    } catch {
      return json({ code: "server", message: "The account service is starting up. Try again in a moment." }, 503, cors(request, env));
    }
    return handle(request, env, { now: Date.now, keys: googleKeys, sendMail: sendWithResend });
  },
};
