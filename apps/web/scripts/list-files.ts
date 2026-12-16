import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";

interface FileEntry {
  file_name: string;
  file_hash: string;
  download_url: string;
}

/**
 * One entry per file in the build, with the sha256 of its raw bytes. The updater compares each
 * hash with the files already on the phone (the APK's own copy and earlier bundles) and fetches
 * only the ones it lacks, so the 15 MB model and 15 MB runtime, which almost never change, are
 * reused instead of downloaded again. The files are the same ones this origin already serves.
 */
export function listFiles(distDir: string, origin: string): FileEntry[] {
  const out: FileEntry[] = [];
  const walk = (dir: string, prefix: string): void => {
    for (const name of readdirSync(dir).sort()) {
      const full = `${dir}/${name}`;
      const rel = prefix ? `${prefix}/${name}` : name;
      if (statSync(full).isDirectory()) {
        if (rel === "updates") continue;
        walk(full, rel);
      } else {
        out.push({
          file_name: rel,
          file_hash: createHash("sha256").update(readFileSync(full)).digest("hex"),
          download_url: `${origin}/${rel}`,
        });
      }
    }
  };
  walk(distDir, "");
  return out;
}
