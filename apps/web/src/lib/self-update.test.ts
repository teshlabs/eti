import { describe, expect, it, vi } from "vitest";
import { checkForUpdate, isNewerVersion, nativeManifestFetcher, nativeSatisfies, type UpdaterLike } from "./self-update";

const ORIGIN = "https://eti.teshlabs.workers.dev";
const MANIFEST_URL = `${ORIGIN}/updates/manifest.json`;

function fakeUpdater(overrides: Partial<UpdaterLike> = {}): UpdaterLike {
  return {
    current: vi.fn(async () => ({ bundle: { id: "builtin", version: "202601010000-aaaaaaa", checksum: "" }, native: "1.0.0" })),
    download: vi.fn(async () => ({ id: "new-bundle", version: "202601020000-bbbbbbb", checksum: "abc" })),
    next: vi.fn(async (o: { id: string }) => ({ id: o.id, version: "202601020000-bbbbbbb", checksum: "abc" })),
    ...overrides,
  };
}

function fakeFetch(body: unknown, ok = true, status = 200) {
  return vi.fn(async () => ({ ok, status, json: async () => body }));
}

describe("isNewerVersion", () => {
  it("is true when the leading digit run is larger", () => {
    expect(isNewerVersion("202601020000-bbb", "202601010000-aaa")).toBe(true);
  });
  it("is false when equal or older", () => {
    expect(isNewerVersion("202601010000-aaa", "202601010000-aaa")).toBe(false);
    expect(isNewerVersion("202601010000-aaa", "202601020000-bbb")).toBe(false);
  });
  it("falls back to a plain string compare when there is no leading digit run", () => {
    expect(isNewerVersion("b", "a")).toBe(true);
    expect(isNewerVersion("a", "b")).toBe(false);
  });
});

describe("nativeSatisfies", () => {
  it("passes when native is newer or equal", () => {
    expect(nativeSatisfies("1.2.0", "1.2.0")).toBe(true);
    expect(nativeSatisfies("1.3.0", "1.2.0")).toBe(true);
    expect(nativeSatisfies("2.0.0", "1.9.9")).toBe(true);
  });
  it("fails when native is older", () => {
    expect(nativeSatisfies("1.1.9", "1.2.0")).toBe(false);
  });
  it("ignores a prerelease suffix on either side", () => {
    expect(nativeSatisfies("0.0.0-debug.483", "0.0.0")).toBe(true);
  });
  it("reads a release APK named after its tag, and holds back the APKs from before the native batch", () => {
    expect(nativeSatisfies("v1.0.0", "1.0.0")).toBe(true);
    expect(nativeSatisfies("1.0.0-debug.90", "1.0.0")).toBe(true);
    expect(nativeSatisfies("0.0.0-debug.89", "1.0.0")).toBe(false);
  });
});

describe("checkForUpdate", () => {
  it("never fetches while a service is being listened to", async () => {
    const fetchManifest = fakeFetch({});
    const result = await checkForUpdate({
      manifestUrl: MANIFEST_URL,
      trustedOrigin: ORIGIN,
      isListening: true,
      fetchManifest,
      updater: fakeUpdater(),
    });
    expect(result).toEqual({ outcome: "deferred-listening" });
    expect(fetchManifest).not.toHaveBeenCalled();
  });

  it("rejects a manifest URL on the wrong origin before fetching", async () => {
    const fetchManifest = fakeFetch({});
    const result = await checkForUpdate({
      manifestUrl: "https://evil.example.com/manifest.json",
      trustedOrigin: ORIGIN,
      isListening: false,
      fetchManifest,
      updater: fakeUpdater(),
    });
    expect(result).toEqual({ outcome: "untrusted-origin" });
    expect(fetchManifest).not.toHaveBeenCalled();
  });

  it("rejects a plain-http manifest URL", async () => {
    const fetchManifest = fakeFetch({});
    const result = await checkForUpdate({
      manifestUrl: `http://eti.teshlabs.workers.dev/updates/manifest.json`,
      trustedOrigin: ORIGIN,
      isListening: false,
      fetchManifest,
      updater: fakeUpdater(),
    });
    expect(result).toEqual({ outcome: "untrusted-origin" });
    expect(fetchManifest).not.toHaveBeenCalled();
  });

  it("rejects a manifest whose own bundle url points off the trusted origin", async () => {
    const fetchManifest = fakeFetch({ version: "202601020000-bbb", url: "https://evil.example.com/bundle.zip", checksum: "abc", minNativeVersion: "1.0.0" });
    const updater = fakeUpdater();
    const result = await checkForUpdate({ manifestUrl: MANIFEST_URL, trustedOrigin: ORIGIN, isListening: false, fetchManifest, updater });
    expect(result).toEqual({ outcome: "untrusted-origin" });
    expect(updater.download).not.toHaveBeenCalled();
  });

  it("reports a failed check on a non-ok response, without touching the updater", async () => {
    const fetchManifest = fakeFetch({}, false, 500);
    const updater = fakeUpdater();
    const result = await checkForUpdate({ manifestUrl: MANIFEST_URL, trustedOrigin: ORIGIN, isListening: false, fetchManifest, updater });
    expect(result.outcome).toBe("check-failed");
    expect(updater.current).not.toHaveBeenCalled();
  });

  it("reports a failed check on a malformed manifest body", async () => {
    const fetchManifest = fakeFetch({ version: "202601020000-bbb" });
    const result = await checkForUpdate({ manifestUrl: MANIFEST_URL, trustedOrigin: ORIGIN, isListening: false, fetchManifest, updater: fakeUpdater() });
    expect(result.outcome).toBe("check-failed");
  });

  it("reports a failed check when the fetch itself throws", async () => {
    const fetchManifest = vi.fn(async () => {
      throw new Error("offline");
    });
    const result = await checkForUpdate({ manifestUrl: MANIFEST_URL, trustedOrigin: ORIGIN, isListening: false, fetchManifest, updater: fakeUpdater() });
    expect(result).toEqual({ outcome: "check-failed", reason: "offline" });
  });

  it("is a no-op when the manifest version is not newer than the running bundle", async () => {
    const fetchManifest = fakeFetch({ version: "202601010000-aaaaaaa", url: `${ORIGIN}/updates/202601010000-aaaaaaa.zip`, checksum: "abc", minNativeVersion: "1.0.0" });
    const updater = fakeUpdater();
    const result = await checkForUpdate({ manifestUrl: MANIFEST_URL, trustedOrigin: ORIGIN, isListening: false, fetchManifest, updater });
    expect(result).toEqual({ outcome: "up-to-date", version: "202601010000-aaaaaaa" });
    expect(updater.download).not.toHaveBeenCalled();
  });

  it("skips the download and reports needs-native-update when the native app is too old", async () => {
    const fetchManifest = fakeFetch({ version: "202601020000-bbbbbbb", url: `${ORIGIN}/updates/202601020000-bbbbbbb.zip`, checksum: "abc", minNativeVersion: "2.0.0" });
    const updater = fakeUpdater();
    const result = await checkForUpdate({ manifestUrl: MANIFEST_URL, trustedOrigin: ORIGIN, isListening: false, fetchManifest, updater });
    expect(result).toEqual({ outcome: "needs-native-update", minNativeVersion: "2.0.0", version: "202601020000-bbbbbbb" });
    expect(updater.download).not.toHaveBeenCalled();
  });

  it("discards a bundle that fails its checksum and leaves the running bundle alone", async () => {
    const fetchManifest = fakeFetch({ version: "202601020000-bbbbbbb", url: `${ORIGIN}/updates/202601020000-bbbbbbb.zip`, checksum: "abc", minNativeVersion: "1.0.0" });
    const updater = fakeUpdater({
      download: vi.fn(async () => {
        throw new Error("checksum mismatch");
      }),
    });
    const result = await checkForUpdate({ manifestUrl: MANIFEST_URL, trustedOrigin: ORIGIN, isListening: false, fetchManifest, updater });
    expect(result).toEqual({ outcome: "download-failed", reason: "checksum mismatch" });
    expect(updater.next).not.toHaveBeenCalled();
  });

  it("downloads and queues a genuinely newer, compatible bundle without applying it", async () => {
    const fetchManifest = fakeFetch({ version: "202601020000-bbbbbbb", url: `${ORIGIN}/updates/202601020000-bbbbbbb.zip`, checksum: "abc", minNativeVersion: "1.0.0" });
    const updater = fakeUpdater();
    const result = await checkForUpdate({ manifestUrl: MANIFEST_URL, trustedOrigin: ORIGIN, isListening: false, fetchManifest, updater });
    expect(result).toEqual({ outcome: "update-queued", version: "202601020000-bbbbbbb" });
    expect(updater.download).toHaveBeenCalledWith({ url: `${ORIGIN}/updates/202601020000-bbbbbbb.zip`, version: "202601020000-bbbbbbb", checksum: "abc" });
    expect(updater.next).toHaveBeenCalledWith({ id: "new-bundle" });
  });

  const files = [
    { file_name: "index.html", file_hash: "h1", download_url: `${ORIGIN}/index.html` },
    { file_name: "models/yamnet.onnx", file_hash: "h2", download_url: `${ORIGIN}/models/yamnet.onnx` },
  ];
  const withFiles = (list: unknown) => ({ version: "202601020000-bbbbbbb", url: `${ORIGIN}/updates/x.zip`, checksum: "abc", minNativeVersion: "1.0.0", files: list });

  it("passes the per-file list so unchanged files are reused, not fetched", async () => {
    const updater = fakeUpdater();
    const result = await checkForUpdate({ manifestUrl: MANIFEST_URL, trustedOrigin: ORIGIN, isListening: false, fetchManifest: fakeFetch(withFiles(files)), updater });
    expect(result.outcome).toBe("update-queued");
    expect(updater.download).toHaveBeenCalledWith({ url: `${ORIGIN}/updates/x.zip`, version: "202601020000-bbbbbbb", manifest: files });
  });

  it("refuses a file list that points off the trusted origin", async () => {
    const bad = [{ ...files[0], download_url: "https://evil.example/index.html" }];
    const updater = fakeUpdater();
    const result = await checkForUpdate({ manifestUrl: MANIFEST_URL, trustedOrigin: ORIGIN, isListening: false, fetchManifest: fakeFetch(withFiles(bad)), updater });
    expect(result).toEqual({ outcome: "untrusted-origin" });
    expect(updater.download).not.toHaveBeenCalled();
  });

  it("rejects a malformed file list as an unexpected manifest", async () => {
    const result = await checkForUpdate({ manifestUrl: MANIFEST_URL, trustedOrigin: ORIGIN, isListening: false, fetchManifest: fakeFetch(withFiles([{ file_name: 1 }])), updater: fakeUpdater() });
    expect(result.outcome).toBe("check-failed");
  });
  // The plugin reports built-in code under the APK's own name, which any dated version beats.
  const apkNamed = () =>
    fakeUpdater({ current: vi.fn(async () => ({ bundle: { id: "builtin", version: "1.0.0-debug.90", checksum: "" }, native: "1.0.0-debug.90" })) });

  it("keeps an APK's built-in code when it is newer than production, instead of swapping in older code", async () => {
    const updater = apkNamed();
    const result = await checkForUpdate({ manifestUrl: MANIFEST_URL, trustedOrigin: ORIGIN, isListening: false, fetchManifest: fakeFetch(withFiles(files)), updater, builtinVersion: "202601030000-ccccccc" });
    expect(result).toEqual({ outcome: "up-to-date", version: "202601030000-ccccccc" });
    expect(updater.download).not.toHaveBeenCalled();
  });

  it("updates an APK's built-in code when production is newer", async () => {
    const updater = apkNamed();
    const result = await checkForUpdate({ manifestUrl: MANIFEST_URL, trustedOrigin: ORIGIN, isListening: false, fetchManifest: fakeFetch(withFiles(files)), updater, builtinVersion: "202601010000-aaaaaaa" });
    expect(result.outcome).toBe("update-queued");
  });

  it("compares a downloaded bundle by its own version, not the built-in one", async () => {
    const updater = fakeUpdater({ current: vi.fn(async () => ({ bundle: { id: "abc", version: "202601020000-bbbbbbb", checksum: "" }, native: "1.0.0" })) });
    const result = await checkForUpdate({ manifestUrl: MANIFEST_URL, trustedOrigin: ORIGIN, isListening: false, fetchManifest: fakeFetch(withFiles(files)), updater, builtinVersion: "209901010000-zzzzzzz" });
    expect(result).toEqual({ outcome: "up-to-date", version: "202601020000-bbbbbbb" });
  });
});

describe("nativeManifestFetcher", () => {
  const body = { version: "202601020000-bbbbbbb", url: `${ORIGIN}/updates/x.zip`, checksum: "abc", minNativeVersion: "1.0.0" };

  it("reads the manifest through native HTTP and queues the update", async () => {
    const get = vi.fn(async () => ({ status: 200, data: body }));
    const updater = fakeUpdater();
    const result = await checkForUpdate({ manifestUrl: MANIFEST_URL, trustedOrigin: ORIGIN, isListening: false, fetchManifest: nativeManifestFetcher({ get }), updater });
    expect(result.outcome).toBe("update-queued");
    expect(get).toHaveBeenCalledWith(expect.objectContaining({ url: MANIFEST_URL }));
  });

  it("parses a JSON body that comes back as a string", async () => {
    const fetcher = nativeManifestFetcher({ get: async () => ({ status: 200, data: JSON.stringify(body) }) });
    const response = await fetcher(MANIFEST_URL);
    expect(await response.json()).toEqual(body);
  });

  it("reports a failed check on a non-2xx status", async () => {
    const result = await checkForUpdate({ manifestUrl: MANIFEST_URL, trustedOrigin: ORIGIN, isListening: false, fetchManifest: nativeManifestFetcher({ get: async () => ({ status: 404, data: "" }) }), updater: fakeUpdater() });
    expect(result).toEqual({ outcome: "check-failed", reason: "manifest request failed: 404" });
  });
});
