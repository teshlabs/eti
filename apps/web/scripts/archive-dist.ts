import { ZipArchive } from "archiver";
import { createWriteStream } from "node:fs";
import { fileURLToPath } from "node:url";

/**
 * Zips every file under `sourceDir` into `destZipPath`, with the files directly at the zip
 * root (the shape @capgo/capacitor-updater's `download()` expects: "your app files directly
 * in the zip root, ... must include an index.html file at the root level"). `excludeDir` is a
 * directory name directly under `sourceDir` to skip, so the updates folder being written this
 * same build never zips itself. `skipFiles` are paths relative to `sourceDir` left out of the zip.
 */
export function createArchiver(sourceDir: URL, excludeDir: string, destZipPath: URL, skipFiles: readonly string[] = []): Promise<void> {
  return new Promise((resolve, reject) => {
    const output = createWriteStream(fileURLToPath(destZipPath));
    const archive = new ZipArchive({ zlib: { level: 9 } });

    output.on("close", () => resolve());
    archive.on("error", (error) => reject(error));
    archive.pipe(output);
    archive.glob("**/*", {
      cwd: fileURLToPath(sourceDir),
      dot: true,
      ignore: [`${excludeDir}/**`, ...skipFiles],
    });
    void archive.finalize();
  });
}

/** Cloudflare Workers static assets refuse any single file larger than this. */
export const ASSET_FILE_LIMIT_BYTES = 25 * 1024 * 1024;

/**
 * The second ear's model is left out of the zip: with it the zip passes Cloudflare's per-file
 * limit and the whole deploy fails. The per-file manifest still lists it, so an updater that
 * reads the file list fetches it; one that takes only the zip runs the YAMNet head instead,
 * which is the worker's existing fallback when the second ear cannot be loaded.
 */
export const ZIP_SKIP_FILES: readonly string[] = ["models/mn04.onnx", "models/mn05.onnx", "models/mn10.onnx", "speed/full-part.onnx", "speed/light.onnx", "speed/light-wide.onnx"];
