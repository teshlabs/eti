import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string): string => readFileSync(new URL(path, import.meta.url), "utf8");

describe("native feel", () => {
  const html = read("../index.html");
  const css = read("./native-feel.css");

  it("covers the notch and forbids zoom", () => {
    expect(html).toMatch(/viewport-fit=cover/);
    expect(html).toMatch(/user-scalable=no/);
  });

  it("removes the browser behaviours", () => {
    for (const rule of ["overscroll-behavior: none", "touch-action: manipulation", "-webkit-tap-highlight-color: transparent", "-webkit-touch-callout: none", "user-select: none", "scrollbar-width: none"]) {
      expect(css).toContain(rule);
    }
  });

  it("gives tappable things a press state that only uses transform and opacity", () => {
    const press = /:active[^{]*\{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(press).toMatch(/transform: scale/);
    expect(press).not.toMatch(/width|height|margin|padding|top|left/);
  });

  it("keeps real inputs selectable", () => {
    expect(css).toMatch(/input,[\s\S]*\.copyable[\s\S]*user-select: text/);
  });

  it("applies the top safe area in the shell only, once", () => {
    expect(read("./ui/Shell.svelte")).toContain("padding-top: env(safe-area-inset-top");
    expect(read("./ui/TopBar.svelte")).not.toContain("safe-area-inset-top");
  });

  it("keeps the screen panes from becoming the box that docked bars and sheets are fixed to", () => {
    // A will-change of transform (or any transform at rest) on a pane makes it the containing block for
    // position: fixed, so a bottom sheet or action bar lands at the bottom of the page, off screen.
    const shell = read("./ui/Shell.svelte");
    const rules = shell.slice(shell.indexOf("<style>"));
    expect(rules).not.toMatch(/will-change:\s*[^;]*transform/);
  });
});
