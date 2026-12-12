import { createThemeStore, type ThemeStore } from "./theme";
import { applySystemBars } from "./system-bars";

let store: ThemeStore | null = null;

/** The one theme store for the running app, made on first use. */
export function themeStore(): ThemeStore {
  store ??= createThemeStore({
    doc: document,
    storage: localStorage,
    phoneDark: matchMedia("(prefers-color-scheme: dark)"),
    reducedMotion: matchMedia("(prefers-reduced-motion: reduce)"),
    bars: applySystemBars,
  });
  return store;
}
