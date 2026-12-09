/**
 * Read-only window onto the private eti-recordings bucket, so recorded services can be
 * replayed without any R2 key leaving Cloudflare. A caller proves itself with one
 * bearer token held as the READ_TOKEN Worker secret. There is no way to write, change
 * or delete anything through this Worker; uploads go in through the R2 dashboard.
 *
 * Development tool only. Audio never leaves the phone in the shipping app.
 */

// The few parts of the R2 binding used here, so the handler can be tested with a fake.
export interface R2ObjectInfo {
  key: string;
  size: number;
  uploaded: Date;
  httpEtag: string;
}
export interface R2ObjectBodyLike extends R2ObjectInfo {
  body: ReadableStream;
}
export interface R2BucketLike {
  get(key: string, options?: { range?: { offset?: number; length?: number } }): Promise<R2ObjectBodyLike | null>;
  head(key: string): Promise<R2ObjectInfo | null>;
  list(options?: {
    prefix?: string | undefined;
    cursor?: string | undefined;
    limit?: number;
  }): Promise<{ objects: R2ObjectInfo[]; truncated: boolean; cursor?: string }>;
}

export interface Env {
  BUCKET: R2BucketLike;
  READ_TOKEN?: string | undefined;
}

// A short token is guessable, so refuse to run rather than run open.
const MIN_TOKEN_LENGTH = 32;
const KEY_PATTERN = /^[A-Za-z0-9._\-/]{1,300}$/;

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

const text = (message: string, status: number, extra: Record<string, string> = {}): Response =>
  new Response(message, { status, headers: { "content-type": "text/plain", "cache-control": "no-store", ...extra } });

/** Compare without stopping at the first difference, so timing does not leak how much matched. */
export function sameSecret(given: string, expected: string): boolean {
  const a = new TextEncoder().encode(given);
  const b = new TextEncoder().encode(expected);
  let diff = a.length ^ b.length;
  const length = Math.max(a.length, b.length);
  for (let i = 0; i < length; i++) diff |= (a[i] ?? 0) ^ (b[i] ?? 0);
  return diff === 0;
}

export function parseRange(header: string | null, size: number): { offset: number; length: number } | "invalid" | null {
  if (header === null) return null;
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!match || (match[1] === "" && match[2] === "")) return "invalid";
  let start: number;
  let end: number;
  if (match[1] === "") {
    // "bytes=-500" is the last 500 bytes.
    const suffix = Number(match[2]);
    start = Math.max(0, size - suffix);
    end = size - 1;
  } else {
    start = Number(match[1]);
    end = match[2] === "" ? size - 1 : Math.min(Number(match[2]), size - 1);
  }
  if (start >= size || start > end) return "invalid";
  return { offset: start, length: end - start + 1 };
}

export async function handle(request: Request, env: Env): Promise<Response> {
  if (request.method !== "GET" && request.method !== "HEAD") return text("Read only", 405, { allow: "GET, HEAD" });

  const secret = env.READ_TOKEN;
  if (!secret || secret.length < MIN_TOKEN_LENGTH) return text("Not configured", 500);
  const auth = request.headers.get("authorization") ?? "";
  const given = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  if (!sameSecret(given, secret)) return text("Unauthorised", 401, { "www-authenticate": "Bearer" });

  const url = new URL(request.url);

  if (url.pathname === "/list") {
    const limit = Math.min(1000, Math.max(1, Number(url.searchParams.get("limit") ?? 200) || 200));
    const result = await env.BUCKET.list({
      prefix: url.searchParams.get("prefix") ?? undefined,
      cursor: url.searchParams.get("cursor") ?? undefined,
      limit,
    });
    return json({
      objects: result.objects.map((o) => ({ key: o.key, size: o.size, uploaded: o.uploaded.toISOString() })),
      truncated: result.truncated,
      cursor: result.cursor ?? null,
    });
  }

  if (url.pathname.startsWith("/file/")) {
    const key = decodeURIComponent(url.pathname.slice("/file/".length));
    if (!KEY_PATTERN.test(key) || key.includes("..")) return text("Bad name", 400);

    const info = await env.BUCKET.head(key);
    if (!info) return text("Not found", 404);
    const base: Record<string, string> = {
      "content-type": "audio/wav",
      "accept-ranges": "bytes",
      etag: info.httpEtag,
      "cache-control": "no-store",
    };
    if (request.method === "HEAD") return new Response(null, { status: 200, headers: { ...base, "content-length": String(info.size) } });

    const range = parseRange(request.headers.get("range"), info.size);
    if (range === "invalid") return text("Bad range", 416, { "content-range": `bytes */${info.size}` });
    const object = await env.BUCKET.get(key, range ? { range } : undefined);
    if (!object) return text("Not found", 404);
    if (!range) return new Response(object.body, { status: 200, headers: { ...base, "content-length": String(info.size) } });
    return new Response(object.body, {
      status: 206,
      headers: {
        ...base,
        "content-length": String(range.length),
        "content-range": `bytes ${range.offset}-${range.offset + range.length - 1}/${info.size}`,
      },
    });
  }

  return text("Not found", 404);
}

export default {
  fetch: (request: Request, env: Env): Promise<Response> => handle(request, env),
};
