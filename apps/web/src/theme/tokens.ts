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
    base: "#0e0d0b",
    surface: "#171512",
    raised: "#201d19",
    line: "#332e27",
    text: "#f3efe6",
    dim: "#b7b0a3",
    faint: "#948d80",
    accent: "#ff6a1a",
    onAccent: "#160a03",
    accentSoft: "#ff6a1a29",
    good: "#4ccf7c",
    warn: "#f2c230",
    danger: "#ff6a6e",
    goodSoft: "#4ccf7c24",
    warnSoft: "#f2c23024",
    dangerSoft: "#ff6a6e29",
    track: "#2b2722",
    scrim: "#000000a6",
  },
  Light: {
    base: "#f3efe6",
    surface: "#faf7f1",
    raised: "#e9e3d7",
    line: "#cfc7b8",
    text: "#15130f",
    dim: "#4c463d",
    faint: "#665f53",
    accent: "#a8380a",
    onAccent: "#ffffff",
    accentSoft: "#a8380a14",
    good: "#17622f",
    warn: "#6f4f00",
    danger: "#ad1a33",
    goodSoft: "#17622f1a",
    warnSoft: "#6f4f001a",
    dangerSoft: "#ad1a3317",
    track: "#dcd5c7",
    scrim: "#15130f73",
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
