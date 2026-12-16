import { describe, expect, it } from "vitest";
import { APK_KEY, handle, type Env, type FetcherLike, type R2BucketLike } from "./index";

function fakeInstalls(files: Record<string, Uint8Array> = {}): R2BucketLike {
  return {
    async get(key) {
      const data = files[key];
      if (!data) return null;
      return { size: data.length, body: new Response(data as BodyInit).body as ReadableStream };
    },
  };
}

function fakeAssets(): { fetcher: FetcherLike; calls: Request[] } {
  const calls: Request[] = [];
  return {
    calls,
    fetcher: {
      async fetch(request) {
        calls.push(request);
        return new Response("asset", { status: 200 });
      },
    },
  };
}

const env = (over: Partial<Env> = {}): Env => ({ ASSETS: fakeAssets().fetcher, INSTALLS: fakeInstalls(), ...over });
const call = (path: string, e: Env = env(), method = "GET"): Promise<Response> => handle(new Request(`https://x.test${path}`, { method }), e);

describe("site worker: /install", () => {
  it("serves the install page with no login required", async () => {
    const r = await call("/install");
    expect(r.status).toBe(200);
    expect(r.headers.get("content-type")).toContain("text/html");
    expect(await r.text()).toContain("Install Eti");
  });

  it("serves the install page with a trailing slash too", async () => {
    const r = await call("/install/");
    expect(r.status).toBe(200);
  });

  it("streams the APK from R2 when present", async () => {
    const bytes = Uint8Array.from([1, 2, 3, 4]);
    const r = await call(`/install/${APK_KEY}`, env({ INSTALLS: fakeInstalls({ [APK_KEY]: bytes }) }));
    expect(r.status).toBe(200);
    expect(r.headers.get("content-type")).toBe("application/vnd.android.package-archive");
    expect(r.headers.get("content-length")).toBe("4");
    expect(new Uint8Array(await r.arrayBuffer())).toEqual(bytes);
  });

  it("reports plainly, not as a silent failure, when no APK has been uploaded yet", async () => {
    const r = await call(`/install/${APK_KEY}`);
    expect(r.status).toBe(404);
    expect(await r.text()).toContain("Try again");
  });

  it("refuses a non-GET request to the install page", async () => {
    const r = await call("/install", env(), "POST");
    expect(r.status).toBe(405);
  });
});

describe("site worker: everything else", () => {
  it("falls through to the static assets binding unchanged", async () => {
    const assets = fakeAssets();
    const r = await call("/some/other/path", env({ ASSETS: assets.fetcher }));
    expect(r.status).toBe(200);
    expect(await r.text()).toBe("asset");
    expect(assets.calls).toHaveLength(1);
  });

  it("never touches R2 or the install page for an ordinary asset path", async () => {
    const assets = fakeAssets();
    await call("/updates/manifest.json", env({ ASSETS: assets.fetcher }));
    expect(assets.calls).toHaveLength(1);
  });
});
