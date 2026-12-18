import { execFileSync } from "node:child_process";
import { versionString } from "../src/lib/update-version";

// One function for both the manifest writer and the version baked into the app, so the bundle
// inside an APK and the manifest from the same commit always carry the same string.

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

/** The self-update version of this build. ETI_BUNDLE_VERSION overrides it only for the emulator
 * test in the Android workflow, which needs an APK that is deliberately older than production. */
export function bundleVersion(): string {
  const forced = process.env["ETI_BUNDLE_VERSION"];
  if (forced) return forced;
  const sha = commitSha();
  return versionString(commitDate(sha), sha);
}
