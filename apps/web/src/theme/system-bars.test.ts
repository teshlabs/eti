import { describe, expect, it } from "vitest";
import { barsFor } from "./system-bars";
import { BASE, THEME_KEYS, THEMES } from "./tokens";

describe("barsFor", () => {
  it("gives every theme its own page colour and the right icon tone", () => {
    for (const key of THEME_KEYS) {
      expect(barsFor(key)).toEqual({ color: BASE[key], dark: THEMES[key].dark });
    }
    expect(barsFor("Dark").dark).toBe(true);
    expect(barsFor("Light").dark).toBe(false);
  });
});
