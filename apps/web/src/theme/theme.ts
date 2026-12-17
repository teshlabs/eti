import { BASE, DEFAULT_CHOICE, THEMES, isThemeChoice, migrateChoice, resolveTheme, type ThemeChoice, type ThemeKey } from "./tokens";

/**
 * The theme store. It only ever changes attributes on the document element, so a switch can never
 * restart audio, the engine or the Live state: none of them listen to it.
 */

export const THEME_STORAGE_KEY = "eti.theme";
const REVEAL_MS = 520;
const FALLBACK_MS = 400;
const REDUCED_MS = 150;
const EASE = "cubic-bezier(.2,.8,.2,1)";

export function readThemeChoice(storage: Pick<Storage, "getItem">): ThemeChoice {
  try {
    const saved = storage.getItem(THEME_STORAGE_KEY);
    // Someone who chose one of the four earlier themes lands on the nearest of the two new ones.
    return isThemeChoice(saved) ? saved : migrateChoice(saved);
  } catch {
    // Blocked storage falls back to the default rather than stopping the app.
    return DEFAULT_CHOICE;
  }
}

export function writeThemeChoice(storage: Pick<Storage, "setItem">, choice: ThemeChoice): void {
  try {
    storage.setItem(THEME_STORAGE_KEY, choice);
  } catch {
    // The choice still applies for this visit.
  }
}

/** Anything that shows the theme outside the page: the Android status and navigation bars. */
export type SystemBars = (theme: ThemeKey) => void;

interface ViewTransitionLike {
  ready: Promise<void>;
  finished: Promise<void>;
}
type DocumentWithTransitions = Document & { startViewTransition?: (update: () => void) => ViewTransitionLike };

export interface ThemeStoreEnv {
  doc: Document;
  storage: Storage;
  phoneDark: MediaQueryList;
  reducedMotion: MediaQueryList;
  bars?: SystemBars;
}

export interface ThemeStore {
  choice(): ThemeChoice;
  theme(): ThemeKey;
  /** Apply a choice and save it. `from` is where the tap landed, so the new theme grows from there. */
  set(choice: ThemeChoice, from?: { x: number; y: number }): void;
  subscribe(listener: (choice: ThemeChoice, theme: ThemeKey) => void): () => void;
  dispose(): void;
}

export function createThemeStore(env: ThemeStoreEnv): ThemeStore {
  const { doc, storage, phoneDark, reducedMotion } = env;
  const root = doc.documentElement;
  let current = readThemeChoice(storage);
  const listeners = new Set<(choice: ThemeChoice, theme: ThemeKey) => void>();

  const resolved = (): ThemeKey => resolveTheme(current, phoneDark.matches);

  function paint(): void {
    const theme = resolved();
    root.dataset["theme"] = theme;
    root.style.backgroundColor = BASE[theme];
    root.style.colorScheme = THEMES[theme].dark ? "dark" : "light";
    // The browser chrome and the Android bars change in the same frame as the page.
    doc.querySelector('meta[name="theme-color"]')?.setAttribute("content", BASE[theme]);
    env.bars?.(theme);
    for (const l of listeners) l(current, theme);
  }

  function transition(update: () => void, from?: { x: number; y: number }): void {
    const d = doc as DocumentWithTransitions;
    const reduced = reducedMotion.matches;
    if (typeof d.startViewTransition === "function") {
      root.dataset["themeMotion"] = reduced ? "fade" : "reveal";
      const t = d.startViewTransition(update);
      if (!reduced && from) {
        // A circle growing from the tap, reaching the farthest corner.
        const w = doc.defaultView?.innerWidth ?? 0;
        const h = doc.defaultView?.innerHeight ?? 0;
        const radius = Math.hypot(Math.max(from.x, w - from.x), Math.max(from.y, h - from.y));
        void t.ready.then(() => {
          root.animate(
            { clipPath: [`circle(0px at ${from.x}px ${from.y}px)`, `circle(${radius}px at ${from.x}px ${from.y}px)`] },
            { duration: REVEAL_MS, easing: EASE, pseudoElement: "::view-transition-new(root)" },
          );
        }).catch(() => undefined);
      }
      void t.finished.finally(() => delete root.dataset["themeMotion"]).catch(() => undefined);
      return;
    }
    // Without View Transitions the registered colour properties blend on their own.
    // Reduced motion shortens the blend in CSS.
    root.dataset["themeMotion"] = "blend";
    update();
    const ms = reduced ? REDUCED_MS : FALLBACK_MS;
    doc.defaultView?.setTimeout(() => delete root.dataset["themeMotion"], ms + 50);
  }

  const onPhoneChange = (): void => {
    if (current === "follow") transition(paint);
  };
  phoneDark.addEventListener("change", onPhoneChange);

  // The inline script in index.html has already set the attribute; this keeps the meta tag and bars in step.
  paint();

  return {
    choice: () => current,
    theme: resolved,
    set(choice, from) {
      if (choice === current && root.dataset["theme"] === resolved()) return;
      current = choice;
      writeThemeChoice(storage, choice);
      transition(paint, from);
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    dispose() {
      phoneDark.removeEventListener("change", onPhoneChange);
      listeners.clear();
    },
  };
}
