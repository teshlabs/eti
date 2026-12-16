import type { PasswordHash } from "./types";

/** OWASP's 2023 floor for PBKDF2-HMAC-SHA256 is 600,000; the brief sets 210,000 as the minimum for a phone. */
export const PBKDF2_ITERATIONS = 210_000;
export const MIN_PASSWORD_LENGTH = 8;

const toBase64 = (bytes: Uint8Array): string => btoa(String.fromCharCode(...bytes));
const fromBase64 = (text: string): Uint8Array<ArrayBuffer> => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

async function derive(password: string, salt: Uint8Array<ArrayBuffer>, iterations: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations }, key, 256);
  return new Uint8Array(bits);
}

/** A fresh random salt every time, so two people with the same password store different hashes. */
export async function hashPassword(password: string, iterations = PBKDF2_ITERATIONS): Promise<PasswordHash> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return { algorithm: "PBKDF2-SHA256", iterations, salt: toBase64(salt), hash: toBase64(await derive(password, salt, iterations)) };
}

export async function verifyPassword(password: string, stored: PasswordHash): Promise<boolean> {
  const got = await derive(password, fromBase64(stored.salt), stored.iterations);
  const want = fromBase64(stored.hash);
  if (got.length !== want.length) return false;
  // Compare every byte so the time does not say where the first difference was.
  let diff = 0;
  for (let i = 0; i < got.length; i++) diff |= (got[i] as number) ^ (want[i] as number);
  return diff === 0;
}

export type Strength = "too-short" | "weak" | "fair" | "strong";

/** A hint for the field, in plain words. It guides; the only hard rule is the minimum length. */
export function passwordStrength(password: string): { level: Strength; words: string } {
  if (password.length < MIN_PASSWORD_LENGTH) return { level: "too-short", words: `Use at least ${MIN_PASSWORD_LENGTH} characters` };
  const classes = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((r) => r.test(password)).length;
  const score = classes + (password.length >= 12 ? 1 : 0) + (password.length >= 16 ? 1 : 0);
  if (new Set(password).size < 4) return { level: "weak", words: "Easy to guess. Mix in other letters or numbers" };
  if (score <= 2) return { level: "weak", words: "Easy to guess. Add a number or a longer phrase" };
  if (score <= 3) return { level: "fair", words: "Fair. A longer phrase makes it strong" };
  return { level: "strong", words: "Strong" };
}

export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
export const cleanEmail = (raw: string): string => raw.trim().toLowerCase();
