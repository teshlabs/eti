import { mkdtemp, readFile, readdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { downloadRemote, listRemote } from "./remote";

const data = new Uint8Array(1000).map((_, i) => i % 251);

function fakeWorker(seen: Array<{ url: string; auth: string | null }> = []): typeof fetch {
  return (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    const headers = new Headers(init?.headers);
    seen.push({ url, auth: headers.get("authorization") });
    if (url.includes("/list")) {
      const cursor = new URL(url).searchParams.get("cursor");
      return Response.json(
        cursor
          ? { objects: [{ key: "b.wav", size: 1000, uploaded: "t" }], truncated: false, cursor: null }
          : { objects: [{ key: "a.wav", size: 1000, uploaded: "t" }], truncated: true, cursor: "next" },
      );
    }
    if (init?.method === "HEAD") return new Response(null, { status: 200, headers: { "content-length": "1000" } });
    if (url.endsWith("/file/missing.wav")) return new Response("no", { status: 404, statusText: "Not Found" });
    return new Response(data, { status: 200, headers: { "content-length": "1000" } });
  }) as typeof fetch;
}

describe("listRemote", () => {
  it("follows pages to the end", async () => {
    const all = await listRemote({ baseUrl: "https://w.test/", fetchFn: fakeWorker() });
    expect(all.map((o) => o.key)).toEqual(["a.wav", "b.wav"]);
  });

  it("sends the token when given and nothing when not", async () => {
    const seen: Array<{ url: string; auth: string | null }> = [];
    await listRemote({ baseUrl: "https://w.test", token: "abc", fetchFn: fakeWorker(seen) });
    expect(seen[0]?.auth).toBe("Bearer abc");
    seen.length = 0;
    await listRemote({ baseUrl: "https://w.test", fetchFn: fakeWorker(seen) });
    expect(seen[0]?.auth).toBeNull();
  });

  it("reports a failure without the token in the message", async () => {
    const failing = (async () => new Response("", { status: 401, statusText: "Unauthorised" })) as typeof fetch;
    const error = await listRemote({ baseUrl: "https://w.test", token: "secret-token", fetchFn: failing }).catch((e: Error) => e);
    expect((error as Error).message).toBe("List failed: 401 Unauthorised");
    expect((error as Error).message).not.toContain("secret-token");
  });
});

describe("downloadRemote", () => {
  it("saves the file whole and leaves no temporary file", async () => {
    const dir = await mkdtemp(join(tmpdir(), "eti-"));
    const result = await downloadRemote({ baseUrl: "https://w.test", fetchFn: fakeWorker() }, "services/a.wav", dir);
    expect(result.skipped).toBe(false);
    expect(new Uint8Array(await readFile(result.path))).toEqual(data);
    expect(await readdir(dir)).toEqual(["a.wav"]);
  });

  it("skips a file it already has at the right size", async () => {
    const dir = await mkdtemp(join(tmpdir(), "eti-"));
    await writeFile(join(dir, "a.wav"), data);
    const result = await downloadRemote({ baseUrl: "https://w.test", fetchFn: fakeWorker() }, "a.wav", dir);
    expect(result.skipped).toBe(true);
  });

  it("refuses a download that comes up short and keeps no partial file as the real one", async () => {
    const dir = await mkdtemp(join(tmpdir(), "eti-"));
    const short = (async (_: string | URL | Request, init?: RequestInit) =>
      init?.method === "HEAD"
        ? new Response(null, { headers: { "content-length": "1000" } })
        : new Response(data.slice(0, 400))) as typeof fetch;
    await expect(downloadRemote({ baseUrl: "https://w.test", fetchFn: short }, "a.wav", dir)).rejects.toThrow("incomplete");
    expect(await readdir(dir)).not.toContain("a.wav");
  });

  it("fails clearly when the file is not there", async () => {
    const dir = await mkdtemp(join(tmpdir(), "eti-"));
    await expect(downloadRemote({ baseUrl: "https://w.test", fetchFn: fakeWorker() }, "missing.wav", dir)).rejects.toThrow("404");
  });
});
