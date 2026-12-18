/**
 * Back in a browser and in the installed PWA. Chrome on Android, the iPhone edge swipe and the
 * browser's own back button all walk the page's history; with no history of its own the app would
 * simply close (or leave the site) on the first press. So the app keeps one guard entry above where
 * it started: every back pops the guard, the app takes its own back step, and the guard goes back.
 *
 * One guard rather than an entry per screen, because Etí's own back steps (close a sheet, leave a
 * pushed screen, return to Live) already live in back-stack.ts; a second copy of the stack in the
 * browser's history could only drift from it. At Live's own top the guard is left off and a short
 * note says another back leaves, so a second back really does leave, as Android apps do.
 */

export type BackOutcome = "handled" | "at-root";

export interface HistoryLike {
  readonly state: unknown;
  pushState(data: unknown, unused: string, url?: string | URL | null): void;
  replaceState(data: unknown, unused: string, url?: string | URL | null): void;
}

export interface WindowLike {
  readonly history: HistoryLike;
  addEventListener(type: "popstate", listener: () => void): void;
  removeEventListener(type: "popstate", listener: () => void): void;
}

const GUARD = { eti: "guard" } as const;
const ROOT = { eti: "root" } as const;

function isGuard(state: unknown): boolean {
  return typeof state === "object" && state !== null && (state as { eti?: unknown }).eti === "guard";
}

/**
 * Installs the guard. `onBack` takes one back step and says whether it did something
 * ("handled") or was already at Live's own top ("at-root"); `onLeaveSoon` is told when the next
 * back will leave the app. Returns a function that removes the listener.
 */
export function installHistoryBack(win: WindowLike, onBack: () => BackOutcome, onLeaveSoon: () => void = () => undefined): () => void {
  // A reload can land on the guard itself; marking wherever we are as the root keeps the stack one deep.
  win.history.replaceState(ROOT, "");
  win.history.pushState(GUARD, "");
  const listener = (): void => {
    // The browser's forward button onto the guard: it is armed again, and nothing went back.
    if (isGuard(win.history.state)) return;
    if (onBack() === "handled") win.history.pushState(GUARD, "");
    else onLeaveSoon();
  };
  win.addEventListener("popstate", listener);
  return () => win.removeEventListener("popstate", listener);
}

/** Puts the guard back after the person moved away from Live's top, so the next back is caught again. */
export function rearmHistoryBack(win: WindowLike): void {
  if (!isGuard(win.history.state)) win.history.pushState(GUARD, "");
}
