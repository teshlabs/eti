import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { barsFor } from "./system-bars";
import { BASE, THEME_KEYS, THEMES } from "./tokens";

describe("barsFor", () => {
  it("gives every theme its own page colour and the right icon tone", () => {
    for (const key of THEME_KEYS) {
      expect(barsFor(key)).toEqual({ color: BASE[key], dark: THEMES[key].dark });
    }
    expect(barsFor("Bone").dark).toBe(true);
    expect(barsFor("Paper").dark).toBe(false);
  });

  it("keeps the native launch colour in step with the default theme", () => {
    const xml = readFileSync(new URL("../../../android/android/app/src/main/res/values/colors_eti.xml", import.meta.url), "utf8");
    expect(xml).toContain(`<color name="eti_base">${BASE.Bone}</color>`);
  });
});
