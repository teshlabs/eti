/**
 * The two themes of Etí design v5, Cue card: Dark (the default, because churches are dim), near-black with
 * bone text, and Light (daytime and bright rooms), warm paper with ink. Each is designed on its own, not derived
 * from the other. Amber is the one colour that means "act on this": act is the amber fill of the card or button
 * to act on, with onAct on it; accent is the same meaning as text, darkened on Light so it stays readable
 * (docs/design-v5.md). Red is only for feedback and what cannot be undone. theme.css carries the
 * same numbers as custom properties and theme.test.ts keeps the two in step and checks every
 * text-on-surface pair against the contrast rules (4.5:1 for text, 3:1 for controls).
 */

export const THEME_KEYS = ["Dark", "Light"] as const;
export type ThemeKey = (typeof THEME_KEYS)[number];

/** What is saved: one of the two, or "follow", which picks Dark or Light from the phone. */
export type ThemeChoice = ThemeKey | "follow";

export const DEFAULT_CHOICE: ThemeChoice = "Light";

export const TOKEN_NAMES = [
  "base", "surface", "raised", "line", "text", "dim", "faint", "accent", "onAccent", "accentSoft",
  "act", "onAct", "onDanger", "good", "warn", "danger", "goodSoft", "warnSoft", "dangerSoft", "track", "scrim",
] as const;
export type TokenName = (typeof TOKEN_NAMES)[number];

export const TOKENS: Record<ThemeKey, Record<TokenName, string>> = {
  Dark: {
    base: "#0f0f0e",
    surface: "#1b1a18",
    raised: "#27251f",
    line: "#36332c",
    text: "#f3eee4",
    dim: "#b1a99c",
    faint: "#a39b8e",
    accent: "#ffb23e",
    onAccent: "#1b1305",
    accentSoft: "#ffb23e24",
    act: "#ffb23e",
    onAct: "#1b1305",
    onDanger: "#1c0806",
    good: "#72d49c",
    warn: "#ffc861",
    danger: "#ff6a5c",
    goodSoft: "#72d49c22",
    warnSoft: "#ffc86124",
    dangerSoft: "#ff6a5c1a",
    track: "#2f2d28",
    scrim: "#000000b3",
  },
  Light: {
    base: "#f3efe7",
    surface: "#fffdf9",
    raised: "#e9e3d7",
    line: "#dcd4c5",
    text: "#16140f",
    dim: "#5b564c",
    faint: "#655f53",
    accent: "#8a4f00",
    onAccent: "#fffdf9",
    accentSoft: "#8a4f0014",
    act: "#ffb23e",
    onAct: "#1b1305",
    onDanger: "#fffdf9",
    good: "#136637",
    warn: "#7a4a00",
    danger: "#a8281a",
    goodSoft: "#1366370f",
    warnSoft: "#7a4a0014",
    dangerSoft: "#a8281a12",
    track: "#dcd4c5",
    scrim: "#16140f73",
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
