import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { listFiles } from "./list-files";
import { statSync } from "node:fs";
import { ASSET_FILE_LIMIT_BYTES, ZIP_SKIP_FILES, createArchiver } from "./archive-dist";
import { UPDATE_ORIGIN } from "../src/lib/update-origin";
import { versionString } from "../src/lib/update-version";

// Runs once after `vite build`, writing the self-update manifest and bundle zip straight into
// this build's own output (dist/updates/), so Cloudflare's existing git-triggered deploy of
// apps/web/dist serves both with no extra CI step and no new secret.

// The minimum native (installed APK) version a bundle needs. "0.0.0" means every native install
// satisfies it, which is true until a future bundle calls a native API the current APK lacks --
// bump this only then, to the native versionName that first has it.
const MIN_NATIVE_VERSION = "0.0.0";

function commitSha(): string {
  for (const name of ["GITHUB_SHA", "CF_PAGES_COMMIT_SHA", "WORKERS_CI_COMMIT_SHA"]) {
    const value = process.env[name];
    if (value) return value;
  }
  try {
    return execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim();
  } catch {
    return "0".repeat(40);
  }
}

function commitDate(sha: string): Date {
  try {
    const iso = execFileSync("git", ["show", "-s", "--format=%cI", sha], { encoding: "utf8" }).trim();
    return new Date(iso);
  } catch {
    return new Date();
  }
}

async function main(): Promise<void> {
  const distDir = new URL("../dist/", import.meta.url);
  const updatesDir = new URL("updates/", distDir);
  mkdirSync(updatesDir, { recursive: true });

  const sha = commitSha();
  const version = versionString(commitDate(sha), sha);
  const zipPath = new URL(`${version}.zip`, updatesDir);

  await createArchiver(distDir, "updates", zipPath, ZIP_SKIP_FILES);
  const zipBytes = statSync(zipPath).size;
  if (zipBytes > ASSET_FILE_LIMIT_BYTES) {
    throw new Error(`The update zip is ${zipBytes} bytes, over Cloudflare's ${ASSET_FILE_LIMIT_BYTES} byte limit per file.`);
  }

  const checksum = createHash("sha256").update(readFileSync(zipPath)).digest("hex");

  const manifest = {
    version,
    url: `${UPDATE_ORIGIN}/updates/${version}.zip`,
    checksum,
    minNativeVersion: MIN_NATIVE_VERSION,
    files: listFiles(fileURLToPath(distDir).replace(/\/$/, ""), UPDATE_ORIGIN),
  };
  writeFileSync(new URL("manifest.json", updatesDir), JSON.stringify(manifest, null, 2));

  console.log(`Wrote self-update bundle ${version} (checksum ${checksum.slice(0, 12)}...).`);
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
