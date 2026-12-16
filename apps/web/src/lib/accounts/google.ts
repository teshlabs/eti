import { AuthError } from "./types";

/**
 * Google sign-in. The ID token is checked on this device for audience, issuer and expiry only.
 * It is NOT signature-checked: server verification against Google's published keys arrives with
 * the database (docs/google-sign-in.md). Until then this is acceptable only because the account
 * it opens holds nothing but this device's own settings, never audio, never another person's data.
 */

export interface GoogleProfile {
  sub: string;
  email: string;
  name: string;
}

const ISSUERS = new Set(["https://accounts.google.com", "accounts.google.com"]);

function decodePayload(token: string): Record<string, unknown> | null {
  const part = token.split(".")[1];
  if (!part) return null;
  try {
    const b64 = part.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(part.length / 4) * 4, "=");
    const json = new TextDecoder().decode(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)));
    const value: unknown = JSON.parse(json);
    return typeof value === "object" && value !== null ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export function checkGoogleToken(token: string, clientId: string, nowMs = Date.now()): GoogleProfile {
  const p = decodePayload(token);
  if (!p) throw new AuthError("google-rejected", "Google sent something Etí could not read. Try again.");
  if (p["aud"] !== clientId) throw new AuthError("google-rejected", "This Google sign-in was made for a different app.");
  if (typeof p["iss"] !== "string" || !ISSUERS.has(p["iss"])) throw new AuthError("google-rejected", "This sign-in did not come from Google.");
  if (typeof p["exp"] !== "number" || p["exp"] * 1000 <= nowMs) throw new AuthError("google-rejected", "That Google sign-in has run out. Try again.");
  if (typeof p["sub"] !== "string" || typeof p["email"] !== "string") throw new AuthError("google-rejected", "Google did not share an email address.");
  const name = typeof p["name"] === "string" && p["name"].trim() !== "" ? p["name"].trim() : p["email"].split("@")[0] ?? "Friend";
  return { sub: p["sub"], email: p["email"].toLowerCase(), name };
}

/** The client id comes from build config, never from code. Null until Daniel creates one. */
export function googleClientId(env: Record<string, string | undefined> = import.meta.env as Record<string, string | undefined>): string | null {
  const id = env["VITE_GOOGLE_CLIENT_ID"];
  return id && id.trim() !== "" ? id.trim() : null;
}
