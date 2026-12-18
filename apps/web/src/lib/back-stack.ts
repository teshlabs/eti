import type { TabId } from "../ui";
import { backStepFor, type BackStep, type View } from "./navigation";

/**
 * Open sheets and dialogs register a closer here while they are showing. The newest one is
 * closed first, so back always undoes the most recent thing the person opened.
 */
const overlays: Array<() => void> = [];
let opened: () => void = () => undefined;

/** Told each time a sheet or dialog opens, so the browser's back guard can be put back first. */
export function setOverlayOpened(fn: () => void): void {
  opened = fn;
}

export function pushOverlay(close: () => void): () => void {
  overlays.push(close);
  opened();
  return () => {
    const at = overlays.lastIndexOf(close);
    if (at >= 0) overlays.splice(at, 1);
  };
}

export function overlayCount(): number {
  return overlays.length;
}

export type BackAction =
  | { kind: "overlay" }
  | { kind: "step"; step: BackStep }
  /** A non-Live tab's own top: back returns to the first tab. */
  | { kind: "first-tab" }
  /** The first tab's root: minimise, never exit, so listening carries on in the foreground service. */
  | { kind: "minimise" };

/** Decides what back does, in order: an overlay, a pushed screen, a non-Live tab, then minimise. */
export function resolveBack(state: { overlays: number; view: View; tab: TabId; reportOrigin: "home" | "reports" }): BackAction {
  if (state.overlays > 0) return { kind: "overlay" };
  const step = backStepFor(state.view, state.reportOrigin, state.tab);
  if (step) return { kind: "step", step };
  if (state.tab !== "live") return { kind: "first-tab" };
  return { kind: "minimise" };
}

/** Runs the overlay half of an action; returns whether it handled it. */
export function closeTopOverlay(): boolean {
  const close = overlays.pop();
  if (!close) return false;
  close();
  return true;
}
