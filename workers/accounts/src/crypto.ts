/**
 * Passwords, tokens and Google ID tokens, with the Web Crypto API only, so the same code runs in a
 * Worker and in Node tests.
 */

/** Workers refuse PBKDF2 above 100,000 iterations, so the server uses exactly that. */
export const SERVER_PBKDF2_ITERATIONS = 100_000;

export const toBase64 = (bytes: Uint8Array): string => btoa(String.fromCharCode(...bytes));
export const fromBase64 = (text: string): Uint8Array<ArrayBuffer> => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

function toBase64Url(bytes: Uint8Array): string {
  return toBase64(bytes).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function fromBase64Url(text: string): Uint8Array<ArrayBuffer> {
  const plain = text.replace(/-/g, "+").replace(/_/g, "/");
  return fromBase64(plain + "=".repeat((4 - (plain.length % 4)) % 4));
}

async function derive(password: string, salt: Uint8Array<ArrayBuffer>, iterations: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations }, key, 256));
}

export interface StoredPassword {
  salt: string;
  hash: string;
  iterations: number;
}

export async function hashPassword(password: string, iterations = SERVER_PBKDF2_ITERATIONS): Promise<StoredPassword> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return { salt: toBase64(salt), hash: toBase64(await derive(password, salt, iterations)), iterations };
}

/** Compares every byte, so the time taken does not say where the first difference was. */
export function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) diff |= (a[i] ?? 0) ^ (b[i] ?? 0);
  return diff === 0;
}

export async function verifyPassword(password: string, stored: StoredPassword): Promise<boolean> {
  return sameBytes(await derive(password, fromBase64(stored.salt), stored.iterations), fromBase64(stored.hash));
}

/** 32 random bytes as URL-safe text: a session token or a reset token. */
export function newToken(): string {
  return toBase64Url(crypto.getRandomValues(new Uint8Array(32)));
}

/** Only this is stored, so a copy of the database holds nothing that signs anyone in. */
export async function tokenHash(token: string): Promise<string> {
  return toBase64(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token))));
}

export function newId(prefix: string): string {
  return `${prefix}-${toBase64Url(crypto.getRandomValues(new Uint8Array(12)))}`;
}

// ---- Google ID tokens -------------------------------------------------------------------------

export interface GoogleKey {
  kid: string;
  n: string;
  e: string;
  kty: string;
  alg?: string;
}
export type KeySource = () => Promise<GoogleKey[]>;

export interface GoogleProfile {
  sub: string;
  email: string;
  name: string;
}

export const GOOGLE_CERTS_URL = "https://www.googleapis.com/oauth2/v3/certs";
const GOOGLE_ISSUERS = new Set(["accounts.google.com", "https://accounts.google.com"]);

let cachedKeys: { keys: GoogleKey[]; until: number } | null = null;

/** Google's public keys, kept for an hour; they rotate over days. */
export const googleKeys: KeySource = async () => {
  const now = Date.now();
  if (cachedKeys && cachedKeys.until > now) return cachedKeys.keys;
  const response = await fetch(GOOGLE_CERTS_URL);
  if (!response.ok) throw new Error(`Google keys: ${response.status}`);
  const keys = ((await response.json()) as { keys: GoogleKey[] }).keys;
  cachedKeys = { keys, until: now + 3_600_000 };
  return keys;
};

/**
 * Checks a Google ID token the way Google's guide asks: an RS256 signature from one of Google's
 * current keys, Google as the issuer, one of our client ids as the audience, not expired, and a
 * verified email. Returns null for anything else, never throws on a bad token.
 */
export async function verifyGoogleToken(idToken: string, clientIds: readonly string[], keys: KeySource, nowSeconds: number): Promise<GoogleProfile | null> {
  const parts = idToken.split(".");
  if (parts.length !== 3 || clientIds.length === 0) return null;
  const [h, p, s] = parts as [string, string, string];
  let header: { alg?: string; kid?: string };
  let claims: Record<string, unknown>;
  try {
    header = JSON.parse(new TextDecoder().decode(fromBase64Url(h))) as typeof header;
    claims = JSON.parse(new TextDecoder().decode(fromBase64Url(p))) as Record<string, unknown>;
  } catch {
    return null;
  }
  if (header.alg !== "RS256" || typeof header.kid !== "string") return null;
  const jwk = (await keys()).find((k) => k.kid === header.kid);
  if (!jwk) return null;
  const key = await crypto.subtle.importKey("jwk", { kty: jwk.kty, n: jwk.n, e: jwk.e, alg: "RS256", ext: true }, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
  const ok = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, fromBase64Url(s), new TextEncoder().encode(`${h}.${p}`));
  if (!ok) return null;
  if (typeof claims["iss"] !== "string" || !GOOGLE_ISSUERS.has(claims["iss"])) return null;
  if (typeof claims["aud"] !== "string" || !clientIds.includes(claims["aud"])) return null;
  if (typeof claims["exp"] !== "number" || claims["exp"] < nowSeconds) return null;
  if (claims["email_verified"] !== true || typeof claims["email"] !== "string" || typeof claims["sub"] !== "string") return null;
  const name = typeof claims["name"] === "string" && claims["name"].trim() !== "" ? claims["name"] : claims["email"].split("@")[0] ?? "";
  return { sub: claims["sub"], email: claims["email"].toLowerCase(), name };
}
