import { describe, expect, it } from "vitest";
import { backStepFor, barTabs, type View } from "./navigation";

describe("backStepFor", () => {
  it("takes each pushed screen back to the one it was pushed from", () => {
    const cases: [View, "home" | "reports", View][] = [
      ["mixer", "home", "setup"],
      ["soundcheck", "home", "mixer"],
      ["label", "home", "main"],
      ["review", "home", "about"],
      ["calibrate", "home", "about"],
      ["about", "home", "main"],
      ["learnTopic", "home", "learn"],
    ];
    for (const [from, origin, to] of cases) {
      const step = backStepFor(from, origin);
      expect(step?.view).toBe(to);
      expect(step?.tab).toBeUndefined();
    }
  });

  it("crosses back into the live tab from setup's and teach's own top screens", () => {
    expect(backStepFor("setup", "home")).toEqual({ tab: "live", view: "main" });
    expect(backStepFor("teach", "home")).toEqual({ tab: "live", view: "main" });
  });

  it("returns a report to wherever it was opened from", () => {
    expect(backStepFor("report", "home")).toEqual({ view: "main" });
    expect(backStepFor("report", "reports")).toEqual({ view: "reports" });
  });

  it("returns null at a tab's own top screen, for the platform's own default", () => {
    for (const top of ["main", "learn", "reports"] as View[]) {
      expect(backStepFor(top, "home")).toBeNull();
    }
  });
});

describe("barTabs", () => {
  it("offers Setup until the venue is set up, then leaves it out of the bar", () => {
    expect(barTabs(false)).toEqual(["live", "setup", "learn", "reports"]);
    expect(barTabs(true)).toEqual(["live", "learn", "reports"]);
  });
});
