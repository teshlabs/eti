// @vitest-environment happy-dom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { mount, unmount } from "svelte";
import { describe, expect, it, vi } from "vitest";
import { defaultInputs, withCount } from "../lib/setup";
import { defaultMixer } from "../lib/mixer-setup";
import Live from "../Live.svelte";
import { BASE, OLD_THEMES, THEME_KEYS, THEMES, TOKENS, TOKEN_NAMES, migrateChoice, resolveTheme, type ThemeKey, type TokenName } from "./tokens";
import { THEME_STORAGE_KEY, createThemeStore, readThemeChoice, writeThemeChoice } from "./theme";

const css = readFileSync(join(__dirname, "theme.css"), "utf8");
const indexHtml = readFileSync(join(__dirname, "../../index.html"), "utf8");

function memory(initial: Record<string, string> = {}): Storage {
  const data = new Map(Object.entries(initial));
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v), removeItem: (k) => void data.delete(k), clear: () => data.clear(), key: () => null, length: 0 } as Storage;
}

function media(matches: boolean): MediaQueryList & { flip(next: boolean): void } {
  const listeners = new Set<() => void>();
  const mq = {
    matches,
    addEventListener: (_: string, l: () => void) => void listeners.add(l),
    removeEventListener: (_: string, l: () => void) => void listeners.delete(l),
    flip(next: boolean) {
      mq.matches = next;
      for (const l of listeners) l();
    },
  };
  return mq as unknown as MediaQueryList & { flip(next: boolean): void };
}

function page(): Document {
  const doc = document.implementation.createHTMLDocument("t");
  doc.head.innerHTML = '<meta name="theme-color" content="#000000">';
  return doc;
}

/** WCAG relative luminance and contrast ratio of two opaque #rrggbb colours. */
function luminance(hex: string): number {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * (c[0] as number) + 0.7152 * (c[1] as number) + 0.0722 * (c[2] as number);
}
export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}
/** A translucent token laid over an opaque one, as the browser paints it. */
function over(top: string, under: string): string {
  const a = parseInt(top.slice(7, 9) || "ff", 16) / 255;
  const mix = [1, 3, 5].map((i) => Math.round(parseInt(top.slice(i, i + 2), 16) * a + parseInt(under.slice(i, i + 2), 16) * (1 - a)));
  return "#" + mix.map((v) => v.toString(16).padStart(2, "0")).join("");
}

describe("tokens", () => {
  it("theme.css carries every token of both themes exactly as tokens.ts has them", () => {
    for (const key of THEME_KEYS) {
      const block = css.match(new RegExp(`\\[data-theme="${key}"\\] \\{([^}]*)\\}`))?.[1] ?? "";
      for (const name of TOKEN_NAMES) expect(block, `${key} ${name}`).toContain(`--${name}: ${TOKENS[key][name]};`);
    }
  });

  it("has exactly two themes, Dark first", () => {
    expect([...THEME_KEYS]).toEqual(["Dark", "Light"]);
    for (const key of THEME_KEYS) expect(THEMES[key].label).toBe(key);
  });

  it("keeps the page backgrounds used before CSS loads in step with the base token", () => {
    for (const key of THEME_KEYS) expect(BASE[key]).toBe(TOKENS[key].base);
  });
});

describe("contrast, checked in both themes", () => {
  const surfaces: TokenName[] = ["base", "surface", "raised"];
  for (const key of THEME_KEYS as readonly ThemeKey[]) {
    const t = TOKENS[key];
    it(`${key}: all text is at least 4.5:1 on every surface`, () => {
      for (const surface of surfaces) {
        for (const text of ["text", "dim", "faint", "accent", "good", "warn", "danger"] as TokenName[]) {
          expect(contrast(t[text], t[surface]), `${text} on ${surface}`).toBeGreaterThanOrEqual(4.5);
        }
      }
    });
    it(`${key}: text on the accent and on the soft tints is at least 4.5:1`, () => {
      expect(contrast(t.onAccent, t.accent)).toBeGreaterThanOrEqual(4.5);
      // The amber act fill carries the instruction itself, in large bold words, so it is held to the text rule.
      expect(contrast(t.onAct, t.act), "onAct on act").toBeGreaterThanOrEqual(4.5);
      expect(contrast(t.onDanger, t.danger), "onDanger on danger").toBeGreaterThanOrEqual(4.5);
      // The danger button is solid, with the page colour as its words.
      expect(contrast(t.base, t.danger), "base on danger").toBeGreaterThanOrEqual(4.5);
      for (const [text, tint] of [["accent", "accentSoft"], ["good", "goodSoft"], ["warn", "warnSoft"], ["danger", "dangerSoft"]] as [TokenName, TokenName][]) {
        for (const surface of surfaces) expect(contrast(t[text], over(t[tint], t[surface])), `${text} on ${tint} on ${surface}`).toBeGreaterThanOrEqual(4.5);
      }
    });
    it(`${key}: control edges and fills are at least 3:1 against the surface they sit on`, () => {
      for (const surface of surfaces) {
        expect(contrast(t.faint, t[surface]), `edge on ${surface}`).toBeGreaterThanOrEqual(3);
        expect(contrast(t.accent, t[surface]), `accent on ${surface}`).toBeGreaterThanOrEqual(3);
      }
    });
  }
});

describe("resolveTheme", () => {
  it("follows the phone: dark is Dark, light is Light", () => {
    expect(resolveTheme("follow", true)).toBe("Dark");
    expect(resolveTheme("follow", false)).toBe("Light");
  });
  it("ignores the phone for an explicit choice", () => {
    expect(resolveTheme("Light", true)).toBe("Light");
    expect(resolveTheme("Dark", false)).toBe("Dark");
  });
});

describe("saved choice", () => {
  it("defaults to Light, round-trips, and ignores junk or blocked storage", () => {
    expect(readThemeChoice(memory())).toBe("Light");
    const s = memory();
    writeThemeChoice(s, "Light");
    expect(readThemeChoice(s)).toBe("Light");
    expect(readThemeChoice(memory({ [THEME_STORAGE_KEY]: "Neon" }))).toBe("Light");
    const blocked = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); } };
    expect(readThemeChoice(blocked)).toBe("Light");
    expect(() => writeThemeChoice(blocked, "Light")).not.toThrow();
  });

  it("moves anyone who chose one of the four earlier themes to the nearest new one, dark to Dark and light to Light", () => {
    expect(OLD_THEMES).toEqual({ Bone: "Dark", Mono: "Dark", Paper: "Light", Linen: "Light" });
    for (const [old, now] of Object.entries(OLD_THEMES)) {
      expect(readThemeChoice(memory({ [THEME_STORAGE_KEY]: old }))).toBe(now);
      expect(migrateChoice(old)).toBe(now);
    }
    // "Follow the phone" survives the move untouched.
    expect(readThemeChoice(memory({ [THEME_STORAGE_KEY]: "follow" }))).toBe("follow");
  });

  it("the store applies a migrated choice on first paint and saves the new name", () => {
    const doc = page();
    const storage = memory({ [THEME_STORAGE_KEY]: "Linen" });
    const store = createThemeStore({ doc, storage, phoneDark: media(true), reducedMotion: media(false) });
    expect(doc.documentElement.dataset["theme"]).toBe("Light");
    store.set("Dark");
    expect(storage.getItem(THEME_STORAGE_KEY)).toBe("Dark");
  });
});

describe("theme store", () => {
  it("applies the saved theme, background, colour scheme and theme-color meta", () => {
    const doc = page();
    const bars = vi.fn();
    createThemeStore({ doc, storage: memory({ [THEME_STORAGE_KEY]: "Light" }), phoneDark: media(true), reducedMotion: media(false), bars });
    expect(doc.documentElement.dataset["theme"]).toBe("Light");
    expect(doc.documentElement.style.colorScheme).toBe("light");
    expect(doc.querySelector('meta[name="theme-color"]')?.getAttribute("content")).toBe(BASE.Light);
    expect(bars).toHaveBeenLastCalledWith("Light");
  });

  it("switches on choice, saves it, and tells the system bars in the same call", () => {
    const doc = page();
    const storage = memory();
    const bars = vi.fn();
    const store = createThemeStore({ doc, storage, phoneDark: media(true), reducedMotion: media(false), bars });
    // Light is the default, so the switch is to Dark.
    store.set("Dark");
    expect(doc.documentElement.dataset["theme"]).toBe("Dark");
    expect(storage.getItem(THEME_STORAGE_KEY)).toBe("Dark");
    expect(bars).toHaveBeenLastCalledWith("Dark");
  });

  it("follows the phone live while following, and not otherwise", () => {
    const doc = page();
    const phone = media(true);
    const store = createThemeStore({ doc, storage: memory({ [THEME_STORAGE_KEY]: "follow" }), phoneDark: phone, reducedMotion: media(false) });
    expect(doc.documentElement.dataset["theme"]).toBe("Dark");
    phone.flip(false);
    expect(doc.documentElement.dataset["theme"]).toBe("Light");
    phone.flip(true);
    expect(doc.documentElement.dataset["theme"]).toBe("Dark");
    store.set("Light");
    phone.flip(false);
    expect(doc.documentElement.dataset["theme"]).toBe("Light");
  });

  it("uses a view transition when there is one, and a circle that starts at the tap", async () => {
    const doc = page();
    const animate = vi.fn();
    doc.documentElement.animate = animate as never;
    let updated = false;
    (doc as unknown as { startViewTransition: unknown }).startViewTransition = (update: () => void) => {
      update();
      updated = true;
      return { ready: Promise.resolve(), finished: Promise.resolve() };
    };
    const store = createThemeStore({ doc, storage: memory(), phoneDark: media(true), reducedMotion: media(false) });
    store.set("Dark", { x: 40, y: 90 });
    await Promise.resolve();
    expect(updated).toBe(true);
    const [keyframes, options] = animate.mock.calls[0] as [{ clipPath: string[] }, { duration: number; pseudoElement: string }];
    expect(keyframes.clipPath[0]).toBe("circle(0px at 40px 90px)");
    expect(options.duration).toBe(520);
    expect(options.pseudoElement).toBe("::view-transition-new(root)");
  });

  it("cross-fades instead of revealing when the phone asks for reduced motion", async () => {
    const doc = page();
    const animate = vi.fn();
    doc.documentElement.animate = animate as never;
    (doc as unknown as { startViewTransition: unknown }).startViewTransition = (update: () => void) => {
      update();
      return { ready: Promise.resolve(), finished: new Promise(() => undefined) };
    };
    const store = createThemeStore({ doc, storage: memory(), phoneDark: media(true), reducedMotion: media(true) });
    store.set("Dark", { x: 1, y: 1 });
    await Promise.resolve();
    expect(animate).not.toHaveBeenCalled();
    expect(doc.documentElement.dataset["themeMotion"]).toBe("fade");
  });

  it("only touches the document element: switching cannot reach audio or Live state", () => {
    const doc = page();
    const body = doc.body.innerHTML;
    const store = createThemeStore({ doc, storage: memory(), phoneDark: media(true), reducedMotion: media(false) });
    store.set("Light");
    expect(doc.body.innerHTML).toBe(body);
  });

  it("switching themes during a live session keeps the session running and changes every token", () => {
    const doc = page();
    const onStop = vi.fn();
    const onCalibrate = vi.fn();
    const inputs = withCount(defaultInputs(), "keys", 1);
    const live = mount(Live, {
      target: doc.body,
      props: {
        frame: null,
        offsetDb: null,
        setup: inputs,
        setupName: "Sunday service",
        showNumbers: false,
        onShowNumbers: () => undefined,
        venue: "church",
        mainWord: "Main",
        mixer: defaultMixer(inputs),
        room: null,
        moment: null,
        instruments: null,
        recognition: "off",
        log: null,
        startDose: 1.5,
        restartCount: 0,
        watchdogState: "running",
        environment: { online: true, battery: null, charging: null, wakeLock: "held", visible: true, thermal: null } as never,
        micPermission: "granted",
        onNoticeAction: () => undefined,
        onPickMoment: () => undefined,
        onAutoMoment: () => undefined,
        onStop,
        onCalibrate,
      },
    });
    const root = doc.body.firstElementChild;
    expect(root).not.toBeNull();

    const store = createThemeStore({ doc, storage: memory(), phoneDark: media(true), reducedMotion: media(false) });
    for (const key of THEME_KEYS) {
      store.set(key);
      // The same session, not a fresh one: the root node the session rendered is still the one in the page.
      expect(doc.body.firstElementChild).toBe(root);
      expect(onStop).not.toHaveBeenCalled();
      expect(onCalibrate).not.toHaveBeenCalled();
    }

    const changed = TOKEN_NAMES.filter((name) => TOKENS.Dark[name] !== TOKENS.Light[name]);
    expect(changed.length).toBeGreaterThan(TOKEN_NAMES.length / 2);

    unmount(live);
  });
});

describe("no-flash script in index.html", () => {
  const script = indexHtml.match(/<script>([\s\S]*?)<\/script>/)?.[1] ?? "";

  function run(saved: string | null, phoneDark: boolean) {
    const doc = page();
    const storage = memory(saved === null ? {} : { [THEME_STORAGE_KEY]: saved });
    new Function("document", "localStorage", "matchMedia", script)(doc, storage, () => ({ matches: phoneDark }));
    return doc;
  }

  it("is present and runs before the stylesheet", () => {
    expect(script).not.toBe("");
    expect(indexHtml.indexOf("<script>")).toBeLessThan(indexHtml.indexOf('rel="manifest"'));
  });

  it("sets the saved theme and its background on the first frame", () => {
    for (const key of THEME_KEYS) {
      const doc = run(key, true);
      expect(doc.documentElement.dataset["theme"]).toBe(key);
      expect(doc.documentElement.style.backgroundColor).not.toBe("");
      expect(doc.querySelector('meta[name="theme-color"]')?.getAttribute("content")).toBe(BASE[key]);
    }
  });

  it("uses Light with nothing saved or junk saved", () => {
    expect(run(null, false).documentElement.dataset["theme"]).toBe("Light");
    expect(run("Neon", false).documentElement.dataset["theme"]).toBe("Light");
  });

  it("maps each earlier theme to the same new theme the app does", () => {
    for (const [old, now] of Object.entries(OLD_THEMES)) expect(run(old, true).documentElement.dataset["theme"]).toBe(now);
  });

  it("follows the phone when asked to", () => {
    expect(run("follow", true).documentElement.dataset["theme"]).toBe("Dark");
    expect(run("follow", false).documentElement.dataset["theme"]).toBe("Light");
  });
});

describe("the accent", () => {
  // Round 5 (Cue card): amber is the one colour that means "act on this". The act fill and the accent text are the
  // same amber in Dark; Light darkens the text form so it stays readable on paper (docs/design-v5.md, "Colour").
  function chroma(hex: string): number {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number];
    return Math.max(r, g, b) - Math.min(r, g, b);
  }
  it("Dark: the act fill and the accent text are one amber", () => {
    expect(TOKENS.Dark.accent).toBe(TOKENS.Dark.act);
  });
  for (const key of THEME_KEYS as readonly ThemeKey[]) {
    it(`${key}: amber and the three meanings are all clearly coloured, and the text is not`, () => {
      expect(chroma(TOKENS[key].text), "text chroma").toBeLessThan(0.1);
      expect(TOKENS[key].act).toBe("#ffb23e");
      for (const c of ["accent", "act", "good", "warn", "danger"] as TokenName[]) expect(chroma(TOKENS[key][c]), `${c} chroma`).toBeGreaterThan(0.25);
    });
  }
});
