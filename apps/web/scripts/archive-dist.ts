import { ZipArchive } from "archiver";
import { createWriteStream } from "node:fs";
import { fileURLToPath } from "node:url";

/**
 * Zips every file under `sourceDir` into `destZipPath`, with the files directly at the zip
 * root (the shape @capgo/capacitor-updater's `download()` expects: "your app files directly
 * in the zip root, ... must include an index.html file at the root level"). `excludeDir` is a
 * directory name directly under `sourceDir` to skip, so the updates folder being written this
 * same build never zips itself.
 */
export function createArchiver(sourceDir: URL, excludeDir: string, destZipPath: URL): Promise<void> {
  return new Promise((resolve, reject) => {
    const output = createWriteStream(fileURLToPath(destZipPath));
    const archive = new ZipArchive({ zlib: { level: 9 } });

    output.on("close", () => resolve());
    archive.on("error", (error) => reject(error));
    archive.pipe(output);
    archive.glob("**/*", {
      cwd: fileURLToPath(sourceDir),
      dot: true,
      ignore: [`${excludeDir}/**`],
    });
    void archive.finalize();
  });
}
