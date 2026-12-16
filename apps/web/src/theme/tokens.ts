/**
 * The two themes of Etí design v3: Dark (the default, because churches are dim) and Light (daytime
 * and bright rooms). Each is designed on its own, not derived from the other. theme.css carries the
 * same numbers as custom properties and theme.test.ts keeps the two in step and checks every
 * text-on-surface pair against the contrast rules (4.5:1 for text, 3:1 for controls).
 */

export const THEME_KEYS = ["Dark", "Light"] as const;
export type ThemeKey = (typeof THEME_KEYS)[number];

/** What is saved: one of the two, or "follow", which picks Dark or Light from the phone. */
export type ThemeChoice = ThemeKey | "follow";

export const DEFAULT_CHOICE: ThemeChoice = "Dark";

export const TOKEN_NAMES = [
  "base", "surface", "raised", "line", "text", "dim", "faint", "accent", "onAccent", "accentSoft",
  "good", "warn", "danger", "goodSoft", "warnSoft", "dangerSoft", "track", "scrim",
] as const;
export type TokenName = (typeof TOKEN_NAMES)[number];

export const TOKENS: Record<ThemeKey, Record<TokenName, string>> = {
  Dark: {
    base: "#0b0d10",
    surface: "#14171c",
    raised: "#1d2128",
    line: "#2d333d",
    text: "#eef1f5",
    dim: "#a6afbc",
    faint: "#8994a3",
    accent: "#5aa8ff",
    onAccent: "#04111f",
    accentSoft: "#5aa8ff29",
    good: "#3fdc98",
    warn: "#ffb83d",
    danger: "#ff6b70",
    goodSoft: "#3fdc9824",
    warnSoft: "#ffb83d24",
    dangerSoft: "#ff6b7029",
    track: "#2a2f38",
    scrim: "#000000a6",
  },
  Light: {
    base: "#f2f4f7",
    surface: "#ffffff",
    raised: "#e8ecf1",
    line: "#c6cdd7",
    text: "#10141a",
    dim: "#445060",
    faint: "#576374",
    accent: "#0b5bd3",
    onAccent: "#ffffff",
    accentSoft: "#0b5bd314",
    good: "#066b43",
    warn: "#8a5000",
    danger: "#b01f25",
    goodSoft: "#08764a1a",
    warnSoft: "#8a50001a",
    dangerSoft: "#bf222917",
    track: "#d5dbe3",
    scrim: "#10141a73",
  },
};

export interface ThemeInfo {
  label: string;
  note: string;
  /** Whether the system bars need light icons (a dark theme) or dark icons (a light one). */
  dark: boolean;
}

export const THEMES: Record<ThemeKey, ThemeInfo> = {
  Dark: { label: "Dark", note: "The default. Easy on the eyes in a dim hall.", dark: true },
  Light: { label: "Light", note: "For daytime and bright rooms.", dark: false },
};

/** The page background per theme, used before any CSS has loaded and for the system bars. */
export const BASE: Record<ThemeKey, string> = { Dark: TOKENS.Dark.base, Light: TOKENS.Light.base };

/** The four earlier themes, mapped to the nearest of the two. Someone who chose one keeps a theme of the same mood. */
export const OLD_THEMES: Record<string, ThemeKey> = { Bone: "Dark", Mono: "Dark", Paper: "Light", Linen: "Light" };

export function isThemeChoice(value: unknown): value is ThemeChoice {
  return value === "follow" || (typeof value === "string" && (THEME_KEYS as readonly string[]).includes(value));
}

/** A saved value from this version or an earlier one, as a choice. Anything unknown is the default. */
export function migrateChoice(value: unknown): ThemeChoice {
  if (isThemeChoice(value)) return value;
  if (typeof value === "string" && value in OLD_THEMES) return OLD_THEMES[value] as ThemeKey;
  return DEFAULT_CHOICE;
}

/** "Match the phone" is Dark when the phone is dark and Light when it is light. */
export function resolveTheme(choice: ThemeChoice, phoneIsDark: boolean): ThemeKey {
  if (choice === "follow") return phoneIsDark ? "Dark" : "Light";
  return choice;
}
