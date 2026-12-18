import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { BASE } from "./tokens";

// The Android splash, system bars and the web view's first frame are drawn before any web code runs,
// so they carry the page colour as a fixed value. These tests fail when the theme moves and they do not,
// which is what left the old Graphite colour in the APK after the v3 and v4 redesigns.
const here = dirname(fileURLToPath(import.meta.url));
const read = (path: string): string => readFileSync(join(here, path), "utf8");
const android = "../../../android";

describe("native page colour matches the default theme", () => {
  it("colors_eti.xml", () => {
    expect(read(`${android}/android/app/src/main/res/values/colors_eti.xml`)).toContain(`<color name="eti_base">${BASE.Light}</color>`);
  });
  it("EtiBarsPlugin's default before the first run saves one", () => {
    expect(read(`${android}/android/app/src/main/java/com/teshlabs/eti/EtiBarsPlugin.java`)).toContain(`Color.parseColor("${BASE.Light}")`);
  });
  it("capacitor.config.json", () => {
    expect((JSON.parse(read(`${android}/capacitor.config.json`)) as { backgroundColor: string }).backgroundColor).toBe(BASE.Light);
  });
  it("the web app manifest, which colours the installed PWA's splash", () => {
    const manifest = JSON.parse(read("../../public/manifest.webmanifest")) as { background_color: string; theme_color: string };
    expect(manifest.background_color).toBe(BASE.Light);
    expect(manifest.theme_color).toBe(BASE.Light);
  });
});
