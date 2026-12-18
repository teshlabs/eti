import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Capacitor's CLI looks for native plugins only in the package.json next to capacitor.config.json
// (apps/android). Until round 4 that file listed none, so `cap ls android` found 0 plugins and the APK
// shipped without the updater, haptics, status bar or app plugins the web code calls. This keeps the
// two lists together.
const read = (path: string): { dependencies?: Record<string, string> } => JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8")) as { dependencies?: Record<string, string> };
const isPlugin = (name: string): boolean => (name.startsWith("@capacitor/") && !["@capacitor/core", "@capacitor/cli", "@capacitor/android"].includes(name)) || name.startsWith("@capgo/capacitor-");

describe("native plugins", () => {
  it("every Capacitor plugin the web app depends on is also a dependency of the Android project", () => {
    const web = Object.keys(read("../package.json").dependencies ?? {}).filter(isPlugin);
    const android = Object.keys(read("../../android/package.json").dependencies ?? {});
    expect(web.length).toBeGreaterThan(0);
    expect(web.filter((name) => !android.includes(name))).toEqual([]);
  });

  // The updater posts usage stats to Capgo's own server unless statsUrl is empty. Updates come only
  // from our origin, so nothing about the phone should go to a third party.
  it("the updater sends no stats to a third party", () => {
    const config = JSON.parse(readFileSync(new URL("../../android/capacitor.config.json", import.meta.url), "utf8")) as { plugins?: { CapacitorUpdater?: { statsUrl?: string } } };
    expect(config.plugins?.CapacitorUpdater?.statsUrl).toBe("");
  });
});
