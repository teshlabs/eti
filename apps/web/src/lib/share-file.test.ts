import { describe, expect, it } from "vitest";
import { PIECE_BYTES, nativeFiles, shareFile, toBase64, type NativeFiles } from "./share-file";

function fakeNative(fail?: Error) {
  const files = new Map<string, Uint8Array>();
  const log: string[] = [];
  const native: NativeFiles = {
    clear: async (folder) => {
      log.push(`clear ${folder}`);
      for (const k of [...files.keys()]) if (k.startsWith(`${folder}/`)) files.delete(k);
    },
    write: async (path, base64, append) => {
      const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
      const before = append ? (files.get(path) ?? new Uint8Array()) : new Uint8Array();
      const joined = new Uint8Array(before.length + bytes.length);
      joined.set(before);
      joined.set(bytes, before.length);
      files.set(path, joined);
    },
    uri: async (path) => `file:///cache/${path}`,
    share: async (title, uri) => {
      if (fail) throw fail;
      log.push(`share ${title} ${uri}`);
    },
  };
  return { native, files, log };
}

const noBrowser = { navigator: {}, download: () => undefined };

describe("shareFile in the Android app", () => {
  it("writes a large file in pieces, byte for byte, then hands it to the share sheet", async () => {
    const bytes = new Uint8Array(PIECE_BYTES * 2 + 12345);
    for (let i = 0; i < bytes.length; i++) bytes[i] = (i * 31 + 7) & 0xff;
    const { native, files, log } = fakeNative();
    const result = await shareFile(new Blob([bytes]), "eti_2026-12-20_service_part1of2.wav", "Etí recording", { ...noBrowser, native });
    expect(result).toBe("shared");
    expect(files.get("eti-share/eti_2026-12-20_service_part1of2.wav")).toEqual(bytes);
    expect(log).toEqual(["clear eti-share", "share Etí recording file:///cache/eti-share/eti_2026-12-20_service_part1of2.wav"]);
  });

  it("clears the last shared file first, so parts do not pile up in the cache", async () => {
    const { native, files } = fakeNative();
    await shareFile(new Blob([new Uint8Array(10)]), "a.wav", "t", { ...noBrowser, native });
    await shareFile(new Blob([new Uint8Array(10)]), "b.wav", "t", { ...noBrowser, native });
    expect([...files.keys()]).toEqual(["eti-share/b.wav"]);
  });

  it("treats closing the share sheet as cancelled, not as an error", async () => {
    const { native } = fakeNative(new Error("Share canceled"));
    expect(await shareFile(new Blob([new Uint8Array(3)]), "a.wav", "t", { ...noBrowser, native })).toBe("cancelled");
  });

  it("is only used in the app with both plugins", () => {
    const p = (n: boolean, plugins: string[]) => ({ isNativePlatform: () => n, isPluginAvailable: (x: string) => plugins.includes(x) });
    expect(nativeFiles(p(false, ["Filesystem", "Share"]))).toBeNull();
    expect(nativeFiles(p(true, ["Filesystem"]))).toBeNull();
    expect(nativeFiles(p(true, ["Filesystem", "Share"]))).not.toBeNull();
  });
});

describe("shareFile in a browser", () => {
  it("uses the share sheet when it takes files, and downloads otherwise", async () => {
    const shared: string[] = [];
    const downloaded: string[] = [];
    const nav = { canShare: () => true, share: async (d: { files?: File[] }) => void shared.push(d.files?.[0]?.name ?? "") };
    expect(await shareFile(new Blob(["x"]), "a.wav", "t", { native: null, navigator: nav, download: (_b, n) => void downloaded.push(n) })).toBe("shared");
    expect(await shareFile(new Blob(["x"]), "b.wav", "t", { native: null, navigator: { canShare: () => false, share: nav.share }, download: (_b, n) => void downloaded.push(n) })).toBe("downloaded");
    expect(await shareFile(new Blob(["x"]), "c.wav", "t", { native: null, navigator: {}, download: (_b, n) => void downloaded.push(n) })).toBe("downloaded");
    expect(shared).toEqual(["a.wav"]);
    expect(downloaded).toEqual(["b.wav", "c.wav"]);
  });

  it("falls back to a download when the share sheet refuses the file", async () => {
    const downloaded: string[] = [];
    const nav = { canShare: () => true, share: async () => Promise.reject(new TypeError("too big")) };
    expect(await shareFile(new Blob(["x"]), "a.wav", "t", { native: null, navigator: nav, download: (_b, n) => void downloaded.push(n) })).toBe("downloaded");
  });
});

describe("toBase64", () => {
  it("matches the platform's own encoding, including on long input", () => {
    const bytes = new Uint8Array(100_000).map((_, i) => (i * 13) & 0xff);
    expect(toBase64(bytes)).toBe(Buffer.from(bytes).toString("base64"));
  });
});

describe("saveFile", () => {
  it("downloads in a browser and shares in the app", async () => {
    const { saveFile } = await import("./share-file");
    const downloaded: string[] = [];
    saveFile(new Blob(["x"]), "a.json", { native: null, download: (_b, n) => void downloaded.push(n) });
    expect(downloaded).toEqual(["a.json"]);
    const { native, log } = fakeNative();
    saveFile(new Blob(["x"]), "b.json", { native, download: (_b, n) => void downloaded.push(n) });
    await new Promise((r) => setTimeout(r, 0));
    await new Promise((r) => setTimeout(r, 0));
    expect(downloaded).toEqual(["a.json"]);
    expect(log.at(-1)).toBe("share b.json file:///cache/eti-share/b.json");
  });
});
