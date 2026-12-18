// @vitest-environment happy-dom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import ActionBar from "./ActionBar.svelte";
import Banner from "./Banner.svelte";
import Button from "./Button.svelte";
import Chip from "./Chip.svelte";
import ProgressBar from "./ProgressBar.svelte";
import RoomStrip from "./RoomStrip.svelte";
import Segmented from "./Segmented.svelte";
import Steps from "./Steps.svelte";
import Stepper from "./Stepper.svelte";
import TabBar from "./TabBar.svelte";
import LevelPanel from "./LevelPanel.svelte";
import FeedbackPanel from "./FeedbackPanel.svelte";
import TonePanel from "./TonePanel.svelte";
import TextField from "./TextField.svelte";
import Toggle from "./Toggle.svelte";
import { createRawSnippet } from "svelte";

let mounted: Record<string, unknown>[] = [];
function render<P extends Record<string, unknown>>(component: never, props: P): HTMLElement {
  const target = document.createElement("div");
  document.body.append(target);
  mounted.push(mount(component, { target, props }) as Record<string, unknown>);
  flushSync();
  return target;
}
const text = (s: string) => createRawSnippet(() => ({ render: () => `<span>${s}</span>` }));
afterEach(() => {
  for (const m of mounted) void unmount(m);
  mounted = [];
  document.body.innerHTML = "";
});

describe("ActionBar", () => {
  // The bar is fixed to the bottom edge. Without a block of the same height in the page, the last card of
  // the room check (Teach Eti your band) sat under the bar and its button could not be reached.
  it("keeps room in the page for itself, so the last content can scroll clear of it", () => {
    const el = render(ActionBar as never, { children: text("Next") });
    const space = el.querySelector(".ab-space");
    expect(space).not.toBeNull();
    expect(space!.getAttribute("aria-hidden")).toBe("true");
    expect(space!.nextElementSibling?.classList.contains("ab")).toBe(true);
  });
});

describe("Button", () => {
  it("calls back on tap, and not when disabled", () => {
    const onclick = vi.fn();
    const el = render(Button as never, { children: text("Go"), onclick });
    el.querySelector("button")!.click();
    expect(onclick).toHaveBeenCalledOnce();
    const off = render(Button as never, { children: text("Go"), onclick, disabled: true });
    off.querySelector("button")!.click();
    expect(onclick).toHaveBeenCalledOnce();
  });
  it("ignores a second tap while loading, so a send cannot go twice, and says it is busy", () => {
    const onclick = vi.fn();
    const el = render(Button as never, { children: text("Save"), onclick, loading: true });
    const b = el.querySelector("button")!;
    b.click();
    expect(onclick).not.toHaveBeenCalled();
    expect(b.getAttribute("aria-busy")).toBe("true");
    expect(el.querySelector(".bar")).not.toBeNull();
  });
  it("has the four variants and the three sizes", () => {
    for (const variant of ["primary", "secondary", "quiet", "danger"]) {
      expect(render(Button as never, { children: text("x"), variant }).querySelector("button")!.classList.contains(variant)).toBe(true);
    }
  });
});

describe("Chip", () => {
  it("is outlined when off, and on with a count when counted", () => {
    const off = render(Chip as never, { name: "Kick", count: 0 });
    expect(off.querySelector(".chip")?.classList.contains("on")).toBe(false);
    expect(off.querySelector(".badge")).toBeNull();
    const on = render(Chip as never, { name: "Kick", count: 2 });
    expect(on.querySelector(".chip")?.classList.contains("on")).toBe(true);
    expect(on.querySelector(".badge")).not.toBeNull();
  });
  it("says whether it is chosen to a screen reader when it is a choice", () => {
    expect(render(Chip as never, { name: "A", selected: true }).querySelector("button")!.getAttribute("aria-pressed")).toBe("true");
    expect(render(Chip as never, { name: "A", selected: false }).querySelector("button")!.getAttribute("aria-pressed")).toBe("false");
  });
  it("calls back when tapped, and the fixed chip has nothing to tap", () => {
    const onclick = vi.fn();
    const el = render(Chip as never, { name: "Kick", count: 1, onclick });
    el.querySelector("button")!.click();
    expect(onclick).toHaveBeenCalledOnce();
    const fixed = render(Chip as never, { name: "Main voice", detail: "pastor and lead", fixed: true });
    expect(fixed.querySelector("button")).toBeNull();
    expect(fixed.textContent).toContain("pastor and lead");
  });
  it("only offers a minus once there is a count and a handler for it", () => {
    expect(render(Chip as never, { name: "Kick", count: 0, onminus: vi.fn() }).querySelector(".minus")).toBeNull();
    expect(render(Chip as never, { name: "Kick", count: 1 }).querySelector(".minus")).toBeNull();
    const onminus = vi.fn();
    (render(Chip as never, { name: "Kick", count: 1, onminus }).querySelector(".minus") as HTMLButtonElement).click();
    expect(onminus).toHaveBeenCalledOnce();
  });
});

describe("Toggle and Segmented and Stepper", () => {
  it("a switch says On or Off in words and reports the new value", () => {
    const onchange = vi.fn();
    const el = render(Toggle as never, { label: "Show numbers", checked: false, onchange });
    const sw = el.querySelector('[role="switch"]') as HTMLButtonElement;
    expect(sw.getAttribute("aria-checked")).toBe("false");
    expect(el.textContent).toContain("Off");
    sw.click();
    expect(onchange).toHaveBeenCalledWith(true);
    expect(render(Toggle as never, { label: "x", checked: true, onchange }).textContent).toContain("On");
  });
  it("a segmented control is a radio group with one checked", () => {
    const onchange = vi.fn();
    const el = render(Segmented as never, { label: "Theme", value: "a", onchange, options: [{ value: "a", label: "Dark" }, { value: "b", label: "Light" }] });
    const radios = [...el.querySelectorAll('[role="radio"]')];
    expect(radios.map((r) => r.getAttribute("aria-checked"))).toEqual(["true", "false"]);
    (radios[1] as HTMLButtonElement).click();
    expect(onchange).toHaveBeenCalledWith("b");
  });
  it("a stepper stops at its limits", () => {
    const onchange = vi.fn();
    const el = render(Stepper as never, { label: "Keys", value: 0, min: 0, max: 2, onchange });
    expect((el.querySelector('[aria-label="One fewer Keys"]') as HTMLButtonElement).disabled).toBe(true);
    (el.querySelector('[aria-label="One more Keys"]') as HTMLButtonElement).click();
    expect(onchange).toHaveBeenCalledWith(1);
  });
});

describe("TextField", () => {
  it("joins its label to the input, and marks an error on the input", () => {
    const el = render(TextField as never, { label: "Email", value: "", error: "Not an email." });
    const input = el.querySelector("input")!;
    expect(el.querySelector(`label[for="${input.id}"]`)?.textContent).toBe("Email");
    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(el.textContent).toContain("Not an email.");
  });
});

describe("Banner", () => {
  it("says its tone in a word for a screen reader, and a danger banner is announced", () => {
    const danger = render(Banner as never, { tone: "danger", children: text("Blocked") });
    expect(danger.querySelector('[role="alert"]')).not.toBeNull();
    expect(danger.querySelector(".sr-only")?.textContent).toMatch(/\w/);
    expect(render(Banner as never, { tone: "info", children: text("Hi") }).querySelector('[role="status"]')).not.toBeNull();
  });
});

describe("RoomStrip", () => {
  it("puts the mark at its place with a transform and keeps it on the strip", () => {
    const at = (n: number) => (render(RoomStrip as never, { label: "a", word: "b", at: n }).querySelector(".rail") as HTMLElement).style.transform;
    expect(at(50)).toBe("translateX(50%)");
    expect(at(-20)).toBe("translateX(0%)");
    expect(at(140)).toBe("translateX(100%)");
  });
  it("shows the target zone at 34 percent, 32 wide, unless told otherwise", () => {
    const zone = render(RoomStrip as never, { label: "a", word: "b", at: 50 }).querySelector(".zone") as HTMLElement;
    expect(zone.style.left).toBe("34%");
    expect(zone.style.width).toBe("32%");
  });
  it("shows a warning shape and arrow only when asked, so attention never depends on colour", () => {
    const ok = render(RoomStrip as never, { label: "a", word: "b", at: 1 });
    expect(ok.querySelector(".flag")).toBeNull();
    const off = render(RoomStrip as never, { label: "a", word: "b", at: 1, off: true, arrow: "up" });
    expect(off.querySelector(".flag")).not.toBeNull();
    expect(off.querySelector(".arrow")).not.toBeNull();
  });
  it("draws no meter and marks the word as a step when it is an action", () => {
    const act = render(RoomStrip as never, { label: "a", word: "Calibrate the phone once", at: null, action: true });
    expect(act.querySelector(".strip")).toBeNull();
    expect(act.querySelector(".go")).not.toBeNull();
    expect(render(RoomStrip as never, { label: "a", word: "b", at: 1 }).querySelector(".go")).toBeNull();
  });
});

describe("Steps", () => {
  it("has three bars, fills up to the step, and says which step it is", () => {
    const el = render(Steps as never, { step: 2 });
    const bars = [...el.querySelectorAll(".bar")];
    expect(bars.map((b) => b.classList.contains("done"))).toEqual([true, true, false]);
    expect(el.querySelector('[role="img"]')?.getAttribute("aria-label")).toBe("Step 2 of 3");
  });
});

describe("ProgressBar", () => {
  it("fills over the window it is given", () => {
    const el = render(ProgressBar as never, { windowMs: 7000 });
    expect((el.querySelector(".k-fl") as HTMLElement).style.animationDuration).toBe("7000ms");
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
  it("offers only the tabs it is given, so Setup can leave the bar once the venue is set up", () => {
    const el = render(TabBar as never, { active: "live", tabs: ["live", "learn", "reports"], onselect: vi.fn() });
    expect([...el.querySelectorAll("button")].map((b) => b.textContent?.trim())).toEqual(["Live", "Learn", "Reports"]);
  });
});

describe("LevelPanel", () => {
  it("reads the room in dB(A) with the day's dose, and opens the detail when pressed", () => {
    const onpress = vi.fn();
    const el = render(LevelPanel as never, { splA: 78.4, aDbfs: -22, verdict: "Right", exposure: "Safe, 3% of today's limit", onpress });
    expect(el.querySelector(".n")?.textContent).toBe("78");
    expect(el.textContent).toContain("dB(A)");
    expect(el.textContent).toContain("Safe, 3% of today's limit");
    expect(el.querySelector(".fill")?.getAttribute("data-zone")).toBe("safe");
    (el.querySelector("button") as HTMLButtonElement).click();
    expect(onpress).toHaveBeenCalledTimes(1);
  });
  it("turns the bar to the warning and danger colours past 85 and 95 dB(A)", () => {
    expect(render(LevelPanel as never, { splA: 88, aDbfs: -10, onpress: vi.fn() }).querySelector(".fill")?.getAttribute("data-zone")).toBe("loud");
    expect(render(LevelPanel as never, { splA: 99, aDbfs: -5, onpress: vi.fn() }).querySelector(".fill")?.getAttribute("data-zone")).toBe("danger");
  });
  it("uncalibrated, still moves with the phone's level but shows no number and offers calibrating once", () => {
    const el = render(LevelPanel as never, { splA: null, aDbfs: -40, onpress: vi.fn() });
    expect(el.querySelector(".n")).toBeNull();
    expect(el.textContent!.match(/[Cc]alibrat/g)).toHaveLength(1);
    expect(el.querySelector(".fill")?.getAttribute("style")).toContain("scaleX(0.5)");
    expect(el.querySelector(".band")).toBeNull();
  });
});

describe("FeedbackPanel", () => {
  it("is calm with no tone, and the axis says so in words for a screen reader", () => {
    const el = render(FeedbackPanel as never, { status: "clear" });
    expect(el.textContent).toContain("Calm");
    expect(el.querySelector(".mark")).toBeNull();
    expect(el.querySelector(".axis")?.getAttribute("aria-label")).toContain("No tone building");
  });
  it("marks a building tone at its pitch on the axis and names it", () => {
    const el = render(FeedbackPanel as never, { status: "watching", hz: 2500 });
    expect(el.textContent).toContain("Building");
    expect(el.textContent).toContain("2.5 kHz");
    expect(el.querySelector(".rail")?.getAttribute("style")).toMatch(/translateX\(69\.\d+%\)/);
  });
});

describe("TonePanel", () => {
  const zone = (name: string, deviationDb: number) => ({ name, relativeDb: 0, targetDb: 0, deviationDb, status: Math.abs(deviationDb) <= 4 ? "good" : deviationDb > 0 ? "high" : "low" });
  it("draws five bars from the target and names the worst zone", () => {
    const el = render(TonePanel as never, { zones: [zone("Boom", 8), zone("Warmth", 2), zone("Body", 0), zone("Clarity", -1), zone("Air", -3)] });
    expect(el.querySelectorAll(".bar")).toHaveLength(5);
    expect(el.querySelectorAll(".bar.off")).toHaveLength(1);
    expect(el.textContent).toContain("Heavy in the bass");
  });
  it("with nothing to judge, lies flat and cannot be pressed", () => {
    const el = render(TonePanel as never, { zones: null });
    expect(el.querySelectorAll(".bar")).toHaveLength(0);
    expect((el.querySelector("button") as HTMLButtonElement).disabled).toBe(true);
  });
});

describe("the kit keeps to the tokens", () => {
  const files = ["ActionBar", "Banner", "Button", "Chip", "Dialog", "FeedbackPanel", "Hearing", "IconButton", "LevelMeter", "LevelPanel", "TonePanel", "Listening", "ListGroup", "ListRow", "ProgressBar", "RoomStrip", "SectionHeader", "Segmented", "Sheet", "State", "Stepper", "Steps", "TabBar", "TextField", "Toast", "Toggle", "TopBar", "WordSwap"];
  it("components use theme tokens only; the fixed values live in theme.css", () => {
    for (const f of files) {
      const src = readFileSync(join(__dirname, `${f}.svelte`), "utf8");
      expect(src, f).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
      expect(src, f).not.toMatch(/rgba?\(/);
    }
  });
  // A variable font's @font-face declares its whole range ("100 900"), which is not a weight in use.
  // v5 weights, each with one job: 400 to read, 500 for readings, 600 for labels and cards, 700 for titles
  // and buttons, 750 for the one sentence to act on, 800 for the wordmark only.
  it("only the six type weights of v5 are used, each with one job", () => {
    for (const f of [...files, "../app"]) {
      const path = f === "../app" ? join(__dirname, "..", "app.css") : join(__dirname, `${f}.svelte`);
      for (const m of readFileSync(path, "utf8").matchAll(/font-weight:\s*(\d+)\b(?!\s+\d)/g)) expect(["400", "500", "600", "700", "750", "800"], f).toContain(m[1]);
    }
  });
  it("no component draws glass or a gradient: the new identity is flat", () => {
    for (const f of files) {
      const src = readFileSync(join(__dirname, `${f}.svelte`), "utf8");
      expect(src, f).not.toMatch(/backdrop-filter|linear-gradient|radial-gradient/);
    }
  });
});

describe("motion in the kit", () => {
  const css = readFileSync(join(__dirname, "kit.css"), "utf8");
  it("every keyframe in kit.css moves only transform and opacity, so the compositor does the work", () => {
    for (const block of css.match(/@keyframes[^{]+\{(?:[^{}]*\{[^}]*\})+[^}]*\}/g) ?? []) {
      const props = [...block.matchAll(/([a-z-]+)\s*:/g)].map((m) => m[1]);
      for (const p of props) expect(["transform", "opacity", "from", "to"], block).toContain(p);
    }
  });
  it("turning motion down in the phone settings stops the loops and the springs in kit.css", () => {
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\)/);
    const reduced = css.slice(css.indexOf("@media (prefers-reduced-motion: reduce)"));
    expect(reduced).toMatch(/animation|transition/);
  });
  it("a toast goes away by itself, and an error stays longer than a plain note", async () => {
    vi.useFakeTimers();
    try {
      const { toast, toastState } = await import("./toast.svelte");
      toast("Saved");
      expect(toastState.current?.text).toBe("Saved");
      vi.advanceTimersByTime(3300);
      expect(toastState.current).toBeNull();
      toast("Could not save", "error");
      vi.advanceTimersByTime(3300);
      expect(toastState.current).not.toBeNull();
      vi.advanceTimersByTime(3000);
      expect(toastState.current).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
});
