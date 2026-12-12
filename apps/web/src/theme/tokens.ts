/**
 * The four themes. The values are the ones in docs/design/v2/tokens.json; theme.css carries the
 * same numbers as custom properties and a test keeps the two in step.
 */

export const THEME_KEYS = ["Bone", "Paper", "Linen", "Mono"] as const;
export type ThemeKey = (typeof THEME_KEYS)[number];

/** What is saved: one of the four, or "follow", which picks Bone or Paper from the phone. */
export type ThemeChoice = ThemeKey | "follow";

export const DEFAULT_CHOICE: ThemeChoice = "Bone";

export const TOKEN_NAMES = [
  "base", "text", "dim", "faint", "acc", "accDeep", "accText", "blobA", "blobB", "g1", "g2", "gb", "gh", "gs",
  "track", "zone", "accSoft", "hot", "well", "bar", "glow", "cap",
] as const;
export type TokenName = (typeof TOKEN_NAMES)[number];

export interface ThemeInfo {
  label: string;
  note: string;
  /** Whether the system bars need light icons (a dark theme) or dark icons (a light one). */
  dark: boolean;
}

export const THEMES: Record<ThemeKey, ThemeInfo> = {
  Bone: { label: "Graphite and bone", note: "Default. Warm charcoal and soft cream, easy on the eyes in a dim hall.", dark: true },
  Paper: { label: "Paper and ink", note: "Cream and black ink, for bright halls and daytime.", dark: false },
  Linen: { label: "Linen and olive", note: "Off-white and deep olive. Calm and natural.", dark: false },
  Mono: { label: "Studio mono", note: "Black and white only, like pro studio gear.", dark: true },
};

/** The page background per theme, used before any CSS has loaded and for the system bars. */
export const BASE: Record<ThemeKey, string> = { Bone: "#151412", Paper: "#f3eee4", Linen: "#eee9dd", Mono: "#0a0a0a" };

export function isThemeChoice(value: unknown): value is ThemeChoice {
  return value === "follow" || (typeof value === "string" && (THEME_KEYS as readonly string[]).includes(value));
}

/** "Follow the phone" is Graphite and bone when the phone is dark and Paper and ink when it is light. */
export function resolveTheme(choice: ThemeChoice, phoneIsDark: boolean): ThemeKey {
  if (choice === "follow") return phoneIsDark ? "Bone" : "Paper";
  return choice;
}
