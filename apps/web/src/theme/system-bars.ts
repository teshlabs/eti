import { Capacitor, registerPlugin } from "@capacitor/core";
import { BASE, THEMES, type ThemeKey } from "./tokens";

interface EtiBarsPlugin {
  set(options: { color: string; dark: boolean }): Promise<void>;
}

/**
 * The navigation bar and the saved page colour, which live in this app's own native plugin. An
 * older install does not have it yet; the call then fails and the app simply keeps the bars it
 * has, so a new bundle never needs the new APK to run.
 */
const EtiBars = registerPlugin<EtiBarsPlugin>("EtiBars");

/** What to ask of each bar for a theme: one colour, and light icons on a dark theme or dark icons on a light one. */
export function barsFor(theme: ThemeKey): { color: string; dark: boolean } {
  return { color: BASE[theme], dark: THEMES[theme].dark };
}

/**
 * Colours the status bar and the navigation bar to the theme, edge to edge. Does nothing in a browser.
 */
export function applySystemBars(theme: ThemeKey): void {
  if (!Capacitor.isNativePlatform()) return;
  const { color, dark } = barsFor(theme);
  void import("@capacitor/status-bar")
    .then(({ StatusBar, Style }) =>
      Promise.all([
        StatusBar.setBackgroundColor({ color }),
        // Style.Dark means light icons, for a dark background.
        StatusBar.setStyle({ style: dark ? Style.Dark : Style.Light }),
      ]),
    )
    .catch(() => {
      // The bars are a finish, not a function; the app works with the default ones.
    });
  EtiBars.set({ color, dark }).catch(() => {
    // An install from before this plugin: the navigation bar keeps its default.
  });
}
