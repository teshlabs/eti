/**
 * The accounts server (workers/accounts) seen from the app. Every call is a small JSON request; a
 * failure to reach the server is an "offline" error, so the caller can carry on with this phone's copy.
 */

export interface RemoteAccount {
  id: string;
  name: string;
  email: string;
  method: "email" | "google";
}

export interface RemoteSession {
  token: string;
  account: RemoteAccount;
}

export type RecordKind = "venue" | "setup";

export interface RemoteRecord {
  kind: RecordKind;
  id: string;
  body: Record<string, unknown> | null;
  deleted: boolean;
  rev: number;
  updatedAt: number;
}

export interface RemoteChange {
  kind: RecordKind;
  id: string;
  baseRev: number;
  body: Record<string, unknown> | null;
  updatedAt: number;
}

export interface PushResult {
  rev: number;
  applied: Array<{ kind: RecordKind; id: string; rev: number }>;
  conflicts: RemoteRecord[];
}

export interface Remote {
  signUp(input: { name: string; email: string; password: string }): Promise<RemoteSession>;
  signIn(input: { email: string; password: string }): Promise<RemoteSession>;
  google(idToken: string): Promise<RemoteSession>;
  signOut(token: string): Promise<void>;
  deleteAccount(token: string): Promise<void>;
  requestReset(email: string): Promise<void>;
  confirmReset(token: string, password: string): Promise<RemoteSession>;
  pull(token: string, since: number): Promise<{ rev: number; records: RemoteRecord[] }>;
  push(token: string, changes: RemoteChange[]): Promise<PushResult>;
}

export class RemoteError extends Error {
  constructor(
    /** 0 when the server could not be reached. */
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "RemoteError";
  }
  get offline(): boolean {
    return this.status === 0;
  }
}

/** The server's address from build config. Absent: accounts stay on this phone, exactly as before. */
export function accountsUrl(env: Record<string, string | undefined>): string | null {
  const url = (env["VITE_ACCOUNTS_URL"] ?? "").trim();
  return url.startsWith("https://") ? url.replace(/\/$/, "") : null;
}

export function createRemote(baseUrl: string, fetcher: typeof fetch = (...args) => fetch(...args)): Remote {
  async function call<T>(method: string, path: string, body?: unknown, token?: string): Promise<T> {
    const headers: Record<string, string> = {};
    if (body !== undefined) headers["content-type"] = "application/json";
    if (token) headers["authorization"] = `Bearer ${token}`;
    let response: Response;
    try {
      response = await fetcher(`${baseUrl}${path}`, { method, headers, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
    } catch {
      throw new RemoteError(0, "offline", "Etí could not reach its account service. Check the internet and try again.");
    }
    let parsed: Record<string, unknown> = {};
    try {
      parsed = (await response.json()) as Record<string, unknown>;
    } catch {
      // A body that is not JSON (a proxy's error page) is treated like an empty one.
    }
    if (!response.ok) throw new RemoteError(response.status, typeof parsed["code"] === "string" ? parsed["code"] : "server", typeof parsed["message"] === "string" ? parsed["message"] : "The account service had a problem. Try again.");
    return parsed as T;
  }
  return {
    signUp: (input) => call("POST", "/v1/signup", input),
    signIn: (input) => call("POST", "/v1/signin", input),
    google: (idToken) => call("POST", "/v1/google", { idToken }),
    signOut: async (token) => void (await call("POST", "/v1/signout", {}, token)),
    deleteAccount: async (token) => void (await call("DELETE", "/v1/account", undefined, token)),
    requestReset: async (email) => void (await call("POST", "/v1/reset/request", { email })),
    confirmReset: (token, password) => call("POST", "/v1/reset/confirm", { token, password }),
    pull: (token, since) => call("GET", `/v1/sync?since=${Math.max(0, Math.floor(since))}`, undefined, token),
    push: (token, changes) => call("POST", "/v1/sync", { changes }, token),
  };
}

/** The reset token from a link like https://app/#reset=TOKEN, or null. */
export function resetTokenFrom(hash: string): string | null {
  const match = /(?:^#|&)reset=([A-Za-z0-9_-]{20,})/.exec(hash);
  return match ? (match[1] as string) : null;
}
