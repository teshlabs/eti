import { Capacitor } from "@capacitor/core";
import { BASE, THEMES, type ThemeKey } from "./tokens";

/**
 * Colours the Android status bar to the theme, with light icons on a dark theme and dark icons on a
 * light one. Does nothing in a browser.
 */
export function applySystemBars(theme: ThemeKey): void {
  if (!Capacitor.isNativePlatform()) return;
  void import("@capacitor/status-bar")
    .then(({ StatusBar, Style }) =>
      Promise.all([
        StatusBar.setBackgroundColor({ color: BASE[theme] }),
        // Style.Dark means light icons, for a dark background.
        StatusBar.setStyle({ style: THEMES[theme].dark ? Style.Dark : Style.Light }),
      ]),
    )
    .catch(() => {
      // The bars are a finish, not a function; the app works with the default ones.
    });
}
