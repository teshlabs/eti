/**
 * The two themes of Etí design v4, Quiet room: Dark (the default, because churches are dim), warm graphite
 * with bone text, and Light (daytime and bright rooms), bone paper with graphite text. Each is designed on its
 * own, not derived from the other. The accent is not a hue: it is the text colour itself (bone on Dark,
 * graphite on Light), so the only colours on screen are the three meanings, good, watch and act now
 * (docs/design-v4.md). theme.css carries the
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
    base: "#121110",
    surface: "#1a1917",
    raised: "#252320",
    line: "#2f2c28",
    text: "#ece6da",
    dim: "#aaa398",
    faint: "#969087",
    accent: "#ece6da",
    onAccent: "#161513",
    accentSoft: "#ece6da1f",
    good: "#7fcf9a",
    warn: "#e8b45a",
    danger: "#ff7568",
    goodSoft: "#7fcf9a21",
    warnSoft: "#e8b45a24",
    dangerSoft: "#ff756824",
    track: "#2e2b27",
    scrim: "#000000b3",
  },
  Light: {
    base: "#ede8de",
    surface: "#f8f5ef",
    raised: "#e7e1d6",
    line: "#d9d2c5",
    text: "#1a1917",
    dim: "#55514a",
    faint: "#625d55",
    accent: "#1a1917",
    onAccent: "#f8f5ef",
    accentSoft: "#1a191712",
    good: "#186136",
    warn: "#714900",
    danger: "#a4291a",
    goodSoft: "#18613614",
    warnSoft: "#71490014",
    dangerSoft: "#a4291a12",
    track: "#dcd5c8",
    scrim: "#1a191773",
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
