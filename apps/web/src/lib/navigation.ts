import type { TabId } from "../ui";

export type View =
  | "main"
  | "about"
  | "calibrate"
  | "setup"
  | "mixer"
  | "soundcheck"
  | "teach"
  | "label"
  | "review"
  | "report"
  | "learn"
  | "learnTopic"
  | "reports"
  | "profile"
  | "settings";

export interface BackStep {
  /** Set only when the step also changes which tab is lit (crossing from one tab's content into another's). */
  tab?: TabId;
  view: View;
}

/**
 * What the hardware back button (and the Android back gesture) does: the same step each screen's own
 * back control already takes. Returns null at a tab's own top screen, so the caller can fall back to
 * the platform's default (minimising or closing the app).
 */
export function backStepFor(view: View, reportOrigin: "home" | "reports", tab: TabId = "live"): BackStep | null {
  switch (view) {
    case "setup":
      return { tab: "live", view: "main" };
    case "mixer":
      return { view: "setup" };
    case "soundcheck":
      return { view: "mixer" };
    case "teach":
      return { tab: "live", view: "main" };
    case "label":
      return { view: "main" };
    case "review":
      return { view: "about" };
    case "calibrate":
      // Opened from Live's own card it returns to Live; from Settings, to Settings.
      return { view: tab === "settings" ? "settings" : "main" };
    case "about":
      return { view: "settings" };
    case "profile":
      // Home's venue row opens it too; back returns to wherever it was opened from.
      return { view: tab === "settings" ? "settings" : "main" };
    case "learnTopic":
      return { view: "learn" };
    case "report":
      return { view: reportOrigin === "reports" ? "reports" : "main" };
    default:
      return null;
  }
}

/**
 * The tabs the bar offers: always the same four, so the bar never changes shape under the thumb.
 * Setup is reached from Home's first-run button, Live's corner and Settings.
 */
export const BAR_TABS: readonly TabId[] = ["live", "learn", "reports", "settings"];
