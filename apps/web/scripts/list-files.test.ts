import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { listFiles } from "./list-files";

describe("listFiles", () => {
  it("hashes each file, nests paths, and skips the updates folder", () => {
    const dir = mkdtempSync(join(tmpdir(), "eti-dist-"));
    mkdirSync(join(dir, "assets"));
    mkdirSync(join(dir, "updates"));
    writeFileSync(join(dir, "index.html"), "hello");
    writeFileSync(join(dir, "assets", "a.js"), "abc");
    writeFileSync(join(dir, "updates", "manifest.json"), "{}");
    const files = listFiles(dir, "https://o.example");
    expect(files.map((f) => f.file_name)).toEqual(["assets/a.js", "index.html"]);
    expect(files[1]).toEqual({
      file_name: "index.html",
      file_hash: createHash("sha256").update("hello").digest("hex"),
      download_url: "https://o.example/index.html",
    });
  });

  it("leaves out Cloudflare's config files, which the origin never serves", () => {
    const dir = mkdtempSync(join(tmpdir(), "eti-dist-"));
    writeFileSync(join(dir, "index.html"), "hello");
    writeFileSync(join(dir, "_headers"), "/updates/*");
    expect(listFiles(dir, "https://o.example").map((f) => f.file_name)).toEqual(["index.html"]);
  });
});
