import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";

// Runs public/sw.js against a stand-in for the browser's worker globals, so its routing can be checked
// without a browser.
type Listener = (event: { request?: Request; respondWith?: (r: unknown) => void; waitUntil?: (p: Promise<unknown>) => void }) => void;

function load(saved: string[]) {
  const listeners: Record<string, Listener> = {};
  const store = new Map(saved.map((u) => [u, new Response("old")]));
  const cache = {
    match: vi.fn(async (r: Request) => store.get(typeof r === "string" ? r : r.url)),
    put: vi.fn(async () => undefined),
    addAll: vi.fn(async () => undefined),
    keys: vi.fn(async () => [...store.keys()].map((u) => new Request(u))),
    delete: vi.fn(async (r: Request) => store.delete(r.url)),
  };
  const self = {
    location: { origin: "https://eti.example" },
    addEventListener: (name: string, fn: Listener) => (listeners[name] = fn),
    skipWaiting: vi.fn(),
    clients: { claim: vi.fn(async () => undefined) },
  };
  const caches = { open: vi.fn(async () => cache), keys: vi.fn(async () => ["eti-shell-v2"]), delete: vi.fn(async () => true) };
  const fetch = vi.fn(async () => new Response("fresh"));
  const code = readFileSync(new URL("../../public/sw.js", import.meta.url), "utf8");
  new Function("self", "caches", "fetch", code)(self, caches, fetch);
  return { listeners, store };
}

describe("service worker", () => {
  it("leaves the tester, review and inbox pages, their API and the APK to the network", () => {
    const { listeners } = load([]);
    for (const path of ["/tester", "/tester?os=ios", "/review", "/inbox", "/api/feedback", "/download/eti.apk", "/l/bricolage.woff2"]) {
      const respondWith = vi.fn();
      listeners.fetch!({ request: new Request("https://eti.example" + path), respondWith });
      expect(respondWith, path).not.toHaveBeenCalled();
    }
  });

  it("still serves the app itself from its cache", () => {
    const { listeners } = load([]);
    for (const path of ["/", "/assets/index-abc.js", "/models/yamnet.onnx", "/testers-guide"]) {
      const respondWith = vi.fn();
      listeners.fetch!({ request: new Request("https://eti.example" + path), respondWith });
      expect(respondWith, path).toHaveBeenCalled();
    }
  });

  // A tester's phone kept showing the tester page from an earlier visit after it had changed.
  it("clears site pages an earlier worker saved, and keeps the models", async () => {
    const { listeners, store } = load(["https://eti.example/tester", "https://eti.example/review", "https://eti.example/models/yamnet.onnx", "https://eti.example/"]);
    let done: Promise<unknown> = Promise.resolve();
    listeners.activate!({ waitUntil: (p) => (done = p) });
    await done;
    expect([...store.keys()].sort()).toEqual(["https://eti.example/", "https://eti.example/models/yamnet.onnx"]);
  });
});
