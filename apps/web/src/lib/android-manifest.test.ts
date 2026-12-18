import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const here = dirname(fileURLToPath(import.meta.url));
const androidDir = resolve(here, "../../../android");
const manifest = readFileSync(resolve(androidDir, "android/app/src/main/AndroidManifest.xml"), "utf8");

function declared(permission: string): boolean {
  return manifest.includes(`<uses-permission android:name="android.permission.${permission}"`);
}

// The permissions Capacitor's web view asks Android for before it lets a page open the
// microphone, read from the installed Capacitor itself so an upgrade that adds one is caught.
function capacitorAudioPermissions(): string[] {
  const require = createRequire(resolve(androidDir, "package.json"));
  const root = dirname(require.resolve("@capacitor/android/package.json"));
  const source = readFileSync(resolve(root, "capacitor/src/main/java/com/getcapacitor/BridgeWebChromeClient.java"), "utf8");
  const block = source.split("AUDIO_CAPTURE")[1]?.split("}")[0] ?? "";
  return [...block.matchAll(/Manifest\.permission\.([A-Z_]+)/g)].map((m) => m[1] ?? "");
}

describe("Android manifest", () => {
  it("declares every permission Capacitor needs before the web view may use the microphone", () => {
    // Bug: MODIFY_AUDIO_SETTINGS was missing, so Android refused it with no dialog and
    // calibration said "Etí could not use the microphone" with the microphone allowed.
    const needed = capacitorAudioPermissions();
    expect(needed).toContain("RECORD_AUDIO");
    expect(needed).toContain("MODIFY_AUDIO_SETTINGS");
    for (const permission of needed) expect(declared(permission), permission).toBe(true);
  });

  it("keeps the foreground microphone service the live listening runs in", () => {
    expect(declared("FOREGROUND_SERVICE_MICROPHONE")).toBe(true);
    expect(manifest).toContain('android:foregroundServiceType="microphone"');
  });
});
