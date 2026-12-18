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
  | "profile";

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
export function backStepFor(view: View, reportOrigin: "home" | "reports"): BackStep | null {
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
      return { view: "about" };
    case "about":
      return { view: "main" };
    case "profile":
      return { view: "main" };
    case "learnTopic":
      return { view: "learn" };
    case "report":
      return { view: reportOrigin === "reports" ? "reports" : "main" };
    default:
      return null;
  }
}

/**
 * The tabs the bar offers. Setup is a tab while the venue still has to be set up; once it is, it is
 * changed rarely, so it leaves the bar and is reached from Home, Live's sheet and Profile instead.
 */
export function barTabs(setupSaved: boolean): readonly TabId[] {
  return setupSaved ? ["live", "learn", "reports"] : ["live", "setup", "learn", "reports"];
}
