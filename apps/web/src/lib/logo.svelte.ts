/**
 * Which ear mark the phone shows: the original (the mark in the text colour, so white on the dark
 * theme) or the second logo, a black mark on a cream tile that looks the same on both themes.
 * Stored on the phone, like the theme. The installed app's icon on the home screen is set by the
 * web manifest and cannot change per phone; this changes the mark inside the app and the tab icon.
 */

export type LogoStyle = "original" | "cream";
const KEY = "eti.logo";

export function readLogo(storage: Pick<Storage, "getItem"> | null): LogoStyle {
  try {
    return storage?.getItem(KEY) === "cream" ? "cream" : "original";
  } catch {
    return "original";
  }
}

export function writeLogo(storage: Pick<Storage, "setItem" | "removeItem"> | null, style: LogoStyle): void {
  try {
    if (style === "cream") storage?.setItem(KEY, "cream");
    else storage?.removeItem(KEY);
  } catch {
    // The choice simply will not persist.
  }
}

const storage = (): Storage | null => (typeof localStorage === "undefined" ? null : localStorage);

/** The mark every component reads, so a change shows everywhere at once. */
export const logo = $state<{ style: LogoStyle }>({ style: readLogo(storage()) });

/** The tab icon follows the choice; the file names match public/. */
export function iconHref(style: LogoStyle): string {
  return style === "cream" ? "/icon-cream.svg" : "/icon.svg";
}

export function setLogo(style: LogoStyle): void {
  logo.style = style;
  writeLogo(storage(), style);
  if (typeof document !== "undefined") {
    const link = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    if (link) link.href = iconHref(style);
  }
}

// A phone that chose the cream logo gets the matching tab icon from the first paint of the app.
if (logo.style === "cream" && typeof document !== "undefined") {
  const link = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
  if (link) link.href = iconHref("cream");
}
