import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";
import { ZIP_SKIP_FILES, createArchiver } from "./archive-dist";

describe("update zip", () => {
  it("leaves out the updates folder and the skipped files, and keeps the rest", async () => {
    const dir = mkdtempSync(join(tmpdir(), "eti-zip-"));
    mkdirSync(join(dir, "models"));
    mkdirSync(join(dir, "updates"));
    writeFileSync(join(dir, "index.html"), "<html></html>");
    writeFileSync(join(dir, "models", "yamnet.onnx"), "yamnet-bytes");
    writeFileSync(join(dir, "models", "mn10.onnx"), "mn10-bytes");
    writeFileSync(join(dir, "updates", "old.zip"), "old-zip");
    const zip = join(mkdtempSync(join(tmpdir(), "eti-zip-out-")), "out.zip");
    await createArchiver(pathToFileURL(dir + "/"), "updates", pathToFileURL(zip), ZIP_SKIP_FILES);
    // Zip entry names are stored uncompressed in the local headers and the central directory.
    const names = readFileSync(zip).toString("latin1");
    expect(names).toContain("index.html");
    expect(names).toContain("models/yamnet.onnx");
    expect(names).not.toContain("models/mn10.onnx");
    expect(names).not.toContain("updates/old.zip");
  });
});
