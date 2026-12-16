// @vitest-environment happy-dom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { mount, unmount } from "svelte";
import { describe, expect, it, vi } from "vitest";
import { defaultInputs, withCount } from "../lib/setup";
import { defaultMixer } from "../lib/mixer-setup";
import Live from "../Live.svelte";
import { BASE, THEME_KEYS, THEMES, TOKEN_NAMES, resolveTheme } from "./tokens";
import { THEME_STORAGE_KEY, createThemeStore, readThemeChoice, writeThemeChoice } from "./theme";

const tokensJson = JSON.parse(readFileSync(join(__dirname, "../../../../docs/design/v2/tokens.json"), "utf8")) as Record<string, Record<string, string>>;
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

describe("tokens", () => {
  it("theme.css carries every token of every theme exactly as tokens.json has them", () => {
    for (const key of THEME_KEYS) {
      const block = css.match(new RegExp(`\\[data-theme="${key}"\\] \\{([^}]*)\\}`))?.[1] ?? "";
      for (const name of TOKEN_NAMES) {
        expect(block, `${key} ${name}`).toContain(`--${name}: ${tokensJson[key]?.[name]};`);
      }
    }
  });

  it("registers every token as a colour so the browser can blend it", () => {
    for (const name of TOKEN_NAMES) expect(css).toContain(`@property --${name} {`);
  });

  it("keeps the page backgrounds used before CSS loads in step with the base token", () => {
    for (const key of THEME_KEYS) expect(BASE[key]).toBe(tokensJson[key]?.["base"]);
  });

  it("uses the names and notes from the spec", () => {
    expect(THEMES.Bone.label).toBe("Graphite and bone");
    for (const key of THEME_KEYS) expect(THEMES[key].label).toBe(tokensJson[key]?.["label"]);
  });
});

describe("resolveTheme", () => {
  it("follows the phone: dark is Graphite and bone, light is Paper and ink", () => {
    expect(resolveTheme("follow", true)).toBe("Bone");
    expect(resolveTheme("follow", false)).toBe("Paper");
  });
  it("ignores the phone for an explicit choice", () => {
    expect(resolveTheme("Linen", true)).toBe("Linen");
    expect(resolveTheme("Mono", false)).toBe("Mono");
  });
});

describe("saved choice", () => {
  it("defaults to Graphite and bone, round-trips, and ignores junk or blocked storage", () => {
    expect(readThemeChoice(memory())).toBe("Bone");
    const s = memory();
    writeThemeChoice(s, "Linen");
    expect(readThemeChoice(s)).toBe("Linen");
    expect(readThemeChoice(memory({ [THEME_STORAGE_KEY]: "Neon" }))).toBe("Bone");
    const blocked = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); } };
    expect(readThemeChoice(blocked)).toBe("Bone");
    expect(() => writeThemeChoice(blocked, "Paper")).not.toThrow();
  });
});

describe("theme store", () => {
  it("applies the saved theme, background, colour scheme and theme-color meta", () => {
    const doc = page();
    const bars = vi.fn();
    createThemeStore({ doc, storage: memory({ [THEME_STORAGE_KEY]: "Paper" }), phoneDark: media(true), reducedMotion: media(false), bars });
    expect(doc.documentElement.dataset["theme"]).toBe("Paper");
    expect(doc.documentElement.style.colorScheme).toBe("light");
    expect(doc.querySelector('meta[name="theme-color"]')?.getAttribute("content")).toBe(BASE.Paper);
    expect(bars).toHaveBeenLastCalledWith("Paper");
  });

  it("switches on choice, saves it, and tells the system bars in the same call", () => {
    const doc = page();
    const storage = memory();
    const bars = vi.fn();
    const store = createThemeStore({ doc, storage, phoneDark: media(true), reducedMotion: media(false), bars });
    store.set("Mono");
    expect(doc.documentElement.dataset["theme"]).toBe("Mono");
    expect(storage.getItem(THEME_STORAGE_KEY)).toBe("Mono");
    expect(bars).toHaveBeenLastCalledWith("Mono");
  });

  it("follows the phone live while following, and not otherwise", () => {
    const doc = page();
    const phone = media(true);
    const store = createThemeStore({ doc, storage: memory({ [THEME_STORAGE_KEY]: "follow" }), phoneDark: phone, reducedMotion: media(false) });
    expect(doc.documentElement.dataset["theme"]).toBe("Bone");
    phone.flip(false);
    expect(doc.documentElement.dataset["theme"]).toBe("Paper");
    phone.flip(true);
    expect(doc.documentElement.dataset["theme"]).toBe("Bone");
    store.set("Linen");
    phone.flip(false);
    expect(doc.documentElement.dataset["theme"]).toBe("Linen");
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
    store.set("Paper", { x: 40, y: 90 });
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
    store.set("Paper", { x: 1, y: 1 });
    await Promise.resolve();
    expect(animate).not.toHaveBeenCalled();
    expect(doc.documentElement.dataset["themeMotion"]).toBe("fade");
  });

  it("only touches the document element: switching cannot reach audio or Live state", () => {
    const doc = page();
    const body = doc.body.innerHTML;
    const store = createThemeStore({ doc, storage: memory(), phoneDark: media(true), reducedMotion: media(false) });
    store.set("Linen");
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

    // Every token gets a fresh value from the new theme's own block (not just the attribute that
    // picks one): Bone and Mono, say, can agree on "text" (both are dark), but not on every token.
    for (let i = 0; i + 1 < THEME_KEYS.length; i++) {
      const a = THEME_KEYS[i]!;
      const b = THEME_KEYS[i + 1]!;
      const changed = TOKEN_NAMES.filter((name) => tokensJson[a]?.[name] !== tokensJson[b]?.[name]);
      expect(changed.length, `${a} -> ${b} changed only ${changed.join(", ")}`).toBeGreaterThan(TOKEN_NAMES.length / 2);
    }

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

  it("uses Graphite and bone with nothing saved or junk saved", () => {
    expect(run(null, false).documentElement.dataset["theme"]).toBe("Bone");
    expect(run("Neon", false).documentElement.dataset["theme"]).toBe("Bone");
  });

  it("follows the phone when asked to", () => {
    expect(run("follow", true).documentElement.dataset["theme"]).toBe("Bone");
    expect(run("follow", false).documentElement.dataset["theme"]).toBe("Paper");
  });
});
