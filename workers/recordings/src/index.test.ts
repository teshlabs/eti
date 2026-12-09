import { describe, expect, it } from "vitest";
import { handle, parseRange, sameSecret, type Env, type R2BucketLike, type R2ObjectInfo } from "./index";

const TOKEN = "t".repeat(40);

function fakeBucket(files: Record<string, Uint8Array>): R2BucketLike {
  const info = (key: string): R2ObjectInfo => ({
    key,
    size: (files[key] as Uint8Array).length,
    uploaded: new Date("2026-12-13T10:15:00Z"),
    httpEtag: `"etag-${key}"`,
  });
  return {
    async head(key) {
      return key in files ? info(key) : null;
    },
    async get(key, options) {
      const data = files[key];
      if (!data) return null;
      const slice = options?.range ? data.slice(options.range.offset ?? 0, (options.range.offset ?? 0) + (options.range.length ?? data.length)) : data;
      return { ...info(key), body: new Response(slice as BodyInit).body as ReadableStream };
    },
    async list(options) {
      const keys = Object.keys(files).filter((k) => k.startsWith(options?.prefix ?? ""));
      return { objects: keys.map(info), truncated: false };
    },
  };
}

const bytes = Uint8Array.from({ length: 100 }, (_, i) => i);
const env = (over: Partial<Env> = {}): Env => ({ BUCKET: fakeBucket({ "a.wav": bytes, "services/b.wav": bytes }), READ_TOKEN: TOKEN, ...over });
const call = (path: string, init: RequestInit = {}, e: Env = env()): Promise<Response> =>
  handle(new Request(`https://x.test${path}`, { ...init, headers: { authorization: `Bearer ${TOKEN}`, ...(init.headers as Record<string, string> | undefined) } }), e);

describe("recordings worker: access", () => {
  it("refuses a request without the token", async () => {
    const r = await handle(new Request("https://x.test/list"), env());
    expect(r.status).toBe(401);
  });
  it("refuses a wrong token, including one that is a prefix of the real one", async () => {
    for (const bad of ["wrong", TOKEN.slice(0, 39), TOKEN + "x"]) {
      const r = await handle(new Request("https://x.test/list", { headers: { authorization: `Bearer ${bad}` } }), env());
      expect(r.status).toBe(401);
    }
  });
  it("fails closed when no token, or a short one, is configured", async () => {
    expect((await call("/list", {}, env({ READ_TOKEN: undefined }))).status).toBe(500);
    expect((await call("/list", {}, env({ READ_TOKEN: "short" }))).status).toBe(500);
  });
  it("is read only", async () => {
    for (const method of ["PUT", "POST", "DELETE"]) expect((await call("/file/a.wav", { method })).status).toBe(405);
  });
  it("compares secrets without early exit semantics", () => {
    expect(sameSecret("abc", "abc")).toBe(true);
    expect(sameSecret("abc", "abd")).toBe(false);
    expect(sameSecret("", "abc")).toBe(false);
  });
});

describe("recordings worker: list and download", () => {
  it("lists objects, filtered by prefix", async () => {
    const all = (await (await call("/list")).json()) as { objects: Array<{ key: string; size: number }> };
    expect(all.objects.map((o) => o.key)).toEqual(["a.wav", "services/b.wav"]);
    const some = (await (await call("/list?prefix=services/")).json()) as { objects: Array<{ key: string }> };
    expect(some.objects.map((o) => o.key)).toEqual(["services/b.wav"]);
  });

  it("serves a whole file", async () => {
    const r = await call("/file/a.wav");
    expect(r.status).toBe(200);
    expect(r.headers.get("content-length")).toBe("100");
    expect(new Uint8Array(await r.arrayBuffer())).toEqual(bytes);
  });

  it("serves a byte range with the right headers", async () => {
    const r = await call("/file/a.wav", { headers: { range: "bytes=10-19" } });
    expect(r.status).toBe(206);
    expect(r.headers.get("content-range")).toBe("bytes 10-19/100");
    expect(Array.from(new Uint8Array(await r.arrayBuffer()))).toEqual([10, 11, 12, 13, 14, 15, 16, 17, 18, 19]);
  });

  it("answers HEAD with the size and no body", async () => {
    const r = await call("/file/a.wav", { method: "HEAD" });
    expect(r.status).toBe(200);
    expect(r.headers.get("content-length")).toBe("100");
    expect(await r.text()).toBe("");
  });

  it("finds a file in a folder, and says 404 for a missing one", async () => {
    expect((await call("/file/services/b.wav")).status).toBe(200);
    expect((await call("/file/nope.wav")).status).toBe(404);
  });

  it("rejects names that try to climb out or use odd characters", async () => {
    expect((await call("/file/..%2Fsecret")).status).toBe(400);
    expect((await call("/file/a%20b.wav")).status).toBe(400);
  });

  it("does not answer other paths", async () => {
    expect((await call("/")).status).toBe(404);
  });
});

describe("parseRange", () => {
  it.each([
    [null, 100, null],
    ["bytes=0-9", 100, { offset: 0, length: 10 }],
    ["bytes=90-", 100, { offset: 90, length: 10 }],
    ["bytes=-10", 100, { offset: 90, length: 10 }],
    ["bytes=90-500", 100, { offset: 90, length: 10 }],
    ["bytes=100-", 100, "invalid"],
    ["bytes=20-10", 100, "invalid"],
    ["lines=1-2", 100, "invalid"],
    ["bytes=-", 100, "invalid"],
  ])("%s on %i bytes", (header, size, want) => {
    expect(parseRange(header, size)).toEqual(want);
  });
});
