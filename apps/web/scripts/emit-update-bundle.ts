import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { listFiles } from "./list-files";
import { statSync } from "node:fs";
import { ASSET_FILE_LIMIT_BYTES, ZIP_SKIP_FILES, createArchiver } from "./archive-dist";
import { UPDATE_ORIGIN } from "../src/lib/update-origin";
import { bundleVersion } from "./build-version";

// Runs once after `vite build`, writing the self-update manifest and bundle zip straight into
// this build's own output (dist/updates/), so Cloudflare's existing git-triggered deploy of
// apps/web/dist serves both with no extra CI step and no new secret.

// The minimum native (installed APK) version a bundle needs. Bumped once, to 1.0.0, for the native
// batch in docs/native-batch.md (Google sign-in through Android, the v4 page colour, the fixed debug
// key): APKs from then on are named 1.0.0-debug.N or v1.x.y, so every one of them satisfies it, and an
// older 0.0.0 APK is told to install the new app once. Bump again only when a bundle needs a native
// API that 1.0.0 lacks.
const MIN_NATIVE_VERSION = "1.0.0";

async function main(): Promise<void> {
  const distDir = new URL("../dist/", import.meta.url);
  const updatesDir = new URL("updates/", distDir);
  mkdirSync(updatesDir, { recursive: true });

  const version = bundleVersion();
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
