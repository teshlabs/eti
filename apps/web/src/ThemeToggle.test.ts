// @vitest-environment happy-dom
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it } from "vitest";
import ThemeToggle from "./ThemeToggle.svelte";
import { themeStore } from "./theme";

let mounted: ReturnType<typeof mount> | null = null;
afterEach(() => {
  if (mounted) void unmount(mounted);
  mounted = null;
  document.body.innerHTML = "";
});

function show(): HTMLButtonElement {
  mounted = mount(ThemeToggle, { target: document.body });
  flushSync();
  const b = document.querySelector<HTMLButtonElement>("button.ib");
  if (!b) throw new Error("no toggle");
  return b;
}

describe("ThemeToggle", () => {
  it("flips between Dark and Light in one tap, and says where the next tap goes", () => {
    themeStore().set("Dark");
    const b = show();
    expect(document.documentElement.dataset["theme"]).toBe("Dark");
    expect(b.getAttribute("aria-label")).toBe("Switch to light mode");

    b.click();
    flushSync();
    expect(document.documentElement.dataset["theme"]).toBe("Light");
    expect(themeStore().choice()).toBe("Light");
    expect(b.getAttribute("aria-label")).toBe("Switch to dark mode");

    b.click();
    flushSync();
    expect(document.documentElement.dataset["theme"]).toBe("Dark");
    expect(b.getAttribute("aria-label")).toBe("Switch to light mode");
  });

  it("is a 44 px icon button with a spoken label, not a bare glyph", () => {
    const b = show();
    expect(b.classList.contains("ib")).toBe(true);
    expect(b.getAttribute("aria-label")).toMatch(/^Switch to (light|dark) mode$/);
  });
});
