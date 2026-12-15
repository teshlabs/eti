// @vitest-environment happy-dom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import Aura from "./Aura.svelte";
import Chip from "./Chip.svelte";
import Meter from "./Meter.svelte";
import Orb from "./Orb.svelte";
import Progress from "./Progress.svelte";
import StepDots from "./StepDots.svelte";
import TabBar from "./TabBar.svelte";
import Tile from "./Tile.svelte";

let mounted: Record<string, unknown>[] = [];
function render<P extends Record<string, unknown>>(component: never, props: P): HTMLElement {
  const target = document.createElement("div");
  document.body.append(target);
  mounted.push(mount(component, { target, props }) as Record<string, unknown>);
  flushSync();
  return target;
}
afterEach(() => {
  for (const m of mounted) void unmount(m);
  mounted = [];
  document.body.innerHTML = "";
});

describe("Meter", () => {
  it("puts the dot at its place with a transform, and keeps it on the track", () => {
    const el = render(Meter as never, { at: 50 });
    expect((el.querySelector(".rail") as HTMLElement).style.transform).toBe("translateX(50%)");
    const low = render(Meter as never, { at: -20 });
    expect((low.querySelector(".rail") as HTMLElement).style.transform).toBe("translateX(0%)");
    const high = render(Meter as never, { at: 140 });
    expect((high.querySelector(".rail") as HTMLElement).style.transform).toBe("translateX(100%)");
  });
  it("shows the target zone at 34 percent, 32 wide", () => {
    const css = readFileSync(join(__dirname, "Meter.svelte"), "utf8");
    expect(css).toContain("left: 34%");
    expect(css).toContain("width: 32%");
  });
});

describe("Tile", () => {
  it("shows the label and word, and the attention rule only when the reading is off", () => {
    const ok = render(Tile as never, { label: "The voice", word: "Clear", at: 56 });
    expect(ok.textContent).toContain("The voice");
    expect(ok.querySelector(".word")?.classList.contains("attention")).toBe(false);
    const off = render(Tile as never, { label: "The voice", word: "Buried", at: 22, off: true });
    expect(off.querySelector(".word")?.classList.contains("attention")).toBe(true);
  });
  it("shows an arrow only when asked", () => {
    expect(render(Tile as never, { label: "a", word: "b", at: 1 }).querySelector("svg")).toBeNull();
    expect(render(Tile as never, { label: "a", word: "b", at: 1, arrow: "up" }).querySelector("svg")).not.toBeNull();
  });
});

describe("Chip", () => {
  it("is glass when off, and accent with a count when on", () => {
    const off = render(Chip as never, { name: "Kick", count: 0 });
    expect(off.querySelector("button")?.classList.contains("g")).toBe(true);
    expect(off.querySelector(".badge")).toBeNull();
    const on = render(Chip as never, { name: "Kick", count: 2 });
    expect(on.querySelector("button")?.classList.contains("g")).toBe(false);
    expect(on.querySelector(".badge")).not.toBeNull();
  });
  it("calls back when tapped, and the fixed chip has nothing to tap", () => {
    const onclick = vi.fn();
    const el = render(Chip as never, { name: "Kick", count: 1, onclick });
    (el.querySelector("button") as HTMLButtonElement).click();
    expect(onclick).toHaveBeenCalledOnce();
    const fixed = render(Chip as never, { name: "Main voice", detail: "pastor and lead", fixed: true });
    expect(fixed.querySelector("button")).toBeNull();
    expect(fixed.textContent).toContain("pastor and lead");
  });
  it("only offers a minus once there is a count and a handler for it", () => {
    const off = render(Chip as never, { name: "Kick", count: 0, onminus: vi.fn() });
    expect(off.querySelector(".minus")).toBeNull();
    const onNoHandler = render(Chip as never, { name: "Kick", count: 1 });
    expect(onNoHandler.querySelector(".minus")).toBeNull();
    const onminus = vi.fn();
    const on = render(Chip as never, { name: "Kick", count: 1, onminus });
    (on.querySelector(".minus") as HTMLButtonElement).click();
    expect(onminus).toHaveBeenCalledOnce();
  });
});

describe("StepDots", () => {
  it("has three bars with the current one marked, and says which step it is", () => {
    const el = render(StepDots as never, { step: 2 });
    const bars = [...el.querySelectorAll(".bar")];
    expect(bars).toHaveLength(3);
    expect(bars.map((b) => b.classList.contains("now"))).toEqual([false, true, false]);
    expect(el.querySelector('[role="img"]')?.getAttribute("aria-label")).toBe("Step 2 of 3");
  });
});

describe("TabBar", () => {
  it("has Live, Setup, Learn and Reports, marks the active one and reports a tap", () => {
    const onselect = vi.fn();
    const el = render(TabBar as never, { active: "setup", onselect });
    const items = [...el.querySelectorAll("button")];
    expect(items.map((b) => b.textContent?.trim())).toEqual(["Live", "Setup", "Learn", "Reports"]);
    expect(items.map((b) => b.getAttribute("aria-current"))).toEqual([null, "page", null, null]);
    items[2]?.click();
    expect(onselect).toHaveBeenCalledWith("learn");
  });

  it("slides its pill to sit behind whichever item is active", () => {
    const rects: Record<string, { left: number; width: number }> = {
      nav: { left: 0, width: 400 },
      Live: { left: 0, width: 100 },
      Setup: { left: 100, width: 100 },
      Learn: { left: 200, width: 100 },
      Reports: { left: 300, width: 100 },
    };
    const original = HTMLElement.prototype.getBoundingClientRect;
    HTMLElement.prototype.getBoundingClientRect = function (this: HTMLElement): DOMRect {
      const key = this.tagName === "NAV" ? "nav" : (this.textContent?.trim() ?? "");
      const r = rects[key] ?? { left: 0, width: 0 };
      return { left: r.left, right: r.left + r.width, top: 0, bottom: 0, width: r.width, height: 0, x: r.left, y: 0, toJSON() {} } as DOMRect;
    };
    try {
      const live = render(TabBar as never, { active: "live", onselect: () => {} });
      const livePill = live.querySelector(".pill") as HTMLElement;
      expect(livePill.style.transform).toBe("translateX(0px)");
      expect(livePill.style.width).toBe("100px");

      const reports = render(TabBar as never, { active: "reports", onselect: () => {} });
      const reportsPill = reports.querySelector(".pill") as HTMLElement;
      expect(reportsPill.style.transform).toBe("translateX(300px)");
      expect(reportsPill.style.width).toBe("100px");
    } finally {
      HTMLElement.prototype.getBoundingClientRect = original;
    }
  });
});

describe("Aura and Orb", () => {
  it("the aura grows only when strong", () => {
    expect(render(Aura as never, {}).querySelector(".strong")).toBeNull();
    expect(render(Aura as never, { strong: true }).querySelectorAll(".strong")).toHaveLength(2);
  });
  it("the orb takes its size, runs fast on request and shows the check only when asked", () => {
    const el = render(Orb as never, { size: 64, fast: true });
    const orb = el.querySelector(".orb") as HTMLElement;
    expect(orb.style.width).toBe("64px");
    expect(orb.classList.contains("k-fast")).toBe(true);
    expect(orb.querySelector("svg")).toBeNull();
    expect(render(Orb as never, { check: true }).querySelector("svg")).not.toBeNull();
  });
});

describe("Progress", () => {
  it("fills over the window it is given", () => {
    const el = render(Progress as never, { windowMs: 7000 });
    expect((el.querySelector(".k-fl") as HTMLElement).style.animationDuration).toBe("7000ms");
  });
});

describe("no colour literals in the kit", () => {
  it("components use theme tokens only; the fixed values live in kit.css", () => {
    const files = ["Aura", "Chip", "GlassButton", "Header", "Meter", "Orb", "Pill", "PrimaryButton", "Progress", "StepDots", "TabBar", "Tile", "WordSwap", "CountUp"];
    for (const f of files) {
      const src = readFileSync(join(__dirname, `${f}.svelte`), "utf8");
      expect(src, f).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
      expect(src, f).not.toMatch(/rgba?\(/);
    }
  });
});

describe("glass survives the CSS build", () => {
  it("declares the prefixed backdrop-filter before the standard one, so the minifier keeps the one Chrome reads", () => {
    const css = readFileSync(join(__dirname, "kit.css"), "utf8");
    for (const block of css.match(/\{[^}]*backdrop-filter[^}]*\}/g) ?? []) {
      expect(block.indexOf("-webkit-backdrop-filter")).toBeLessThan(block.search(/[^-]backdrop-filter/));
    }
    expect(css).toContain("backdrop-filter: blur(18px) saturate(120%)");
  });
});

describe("screen root", () => {
  it("turns off tabular figures for ordinary text and fixes the line height, as the pictures need", () => {
    // Tabular figures on all text widen Inter's spaces; 'normal' line height rounds per platform and drifts the layout.
    const css = readFileSync(join(__dirname, "kit.css"), "utf8");
    const root = css.match(/\.k-screen \{([^}]*)\}/)?.[1] ?? "";
    expect(root).toContain("font-variant-numeric: normal");
    expect(root).toContain("line-height: 1.21");
  });
});
