import { describe, expect, it, vi } from "vitest";
import { installHistoryBack, rearmHistoryBack, type BackOutcome, type WindowLike } from "./history-back";

/** A history with real back and forward semantics, so popstate fires exactly as a browser would. */
function fakeWindow(): WindowLike & { back(): void; forward(): void; left: boolean; depth(): number } {
  const entries: unknown[] = [{ page: "before Eti" }, null];
  let at = 1;
  const listeners = new Set<() => void>();
  const fire = (): void => listeners.forEach((l) => l());
  const win = {
    left: false,
    history: {
      get state() {
        return entries[at];
      },
      pushState(data: unknown) {
        entries.splice(at + 1);
        entries.push(data);
        at = entries.length - 1;
      },
      replaceState(data: unknown) {
        entries[at] = data;
      },
    },
    addEventListener: (_t: "popstate", l: () => void) => listeners.add(l),
    removeEventListener: (_t: "popstate", l: () => void) => listeners.delete(l),
    back() {
      if (at <= 1) {
        // Going below where the app started leaves it: the browser closes the PWA or shows the previous site.
        win.left = true;
        return;
      }
      at -= 1;
      fire();
    },
    forward() {
      if (at < entries.length - 1) {
        at += 1;
        fire();
      }
    },
    depth: () => at,
  };
  return win;
}

describe("back in the browser and the installed app", () => {
  it("back on another tab goes to Live instead of closing the app", () => {
    const win = fakeWindow();
    let tab = "learn";
    installHistoryBack(win, (): BackOutcome => {
      if (tab !== "live") {
        tab = "live";
        return "handled";
      }
      return "at-root";
    });
    win.back();
    expect(tab).toBe("live");
    expect(win.left).toBe(false);
  });

  it("several screens deep, each back takes one step and the app stays open", () => {
    const win = fakeWindow();
    const stack = ["live", "setup", "mixer", "soundcheck"];
    installHistoryBack(win, () => (stack.length > 1 ? (stack.pop(), "handled") : "at-root"));
    win.back();
    win.back();
    win.back();
    expect(stack).toEqual(["live"]);
    expect(win.left).toBe(false);
  });

  it("at Live's top the first back only warns, and the second one leaves", () => {
    const win = fakeWindow();
    const warned = vi.fn();
    installHistoryBack(win, () => "at-root", warned);
    win.back();
    expect(warned).toHaveBeenCalledTimes(1);
    expect(win.left).toBe(false);
    win.back();
    expect(win.left).toBe(true);
  });

  it("after a warning, moving to another tab arms back again", () => {
    const win = fakeWindow();
    let tab = "live";
    installHistoryBack(win, () => (tab !== "live" ? ((tab = "live"), "handled") : "at-root"));
    win.back();
    tab = "reports";
    rearmHistoryBack(win);
    win.back();
    expect(tab).toBe("live");
    expect(win.left).toBe(false);
  });

  it("re-arming twice never stacks two guards, so one back is still one step", () => {
    const win = fakeWindow();
    installHistoryBack(win, () => "handled");
    const depth = win.depth();
    rearmHistoryBack(win);
    rearmHistoryBack(win);
    expect(win.depth()).toBe(depth);
  });

  it("the browser's forward button onto the guard takes no step", () => {
    const win = fakeWindow();
    const onBack = vi.fn((): BackOutcome => "handled");
    installHistoryBack(win, onBack);
    win.back();
    expect(onBack).toHaveBeenCalledTimes(1);
    win.forward();
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it("removing it stops catching back", () => {
    const win = fakeWindow();
    const onBack = vi.fn((): BackOutcome => "handled");
    const stop = installHistoryBack(win, onBack);
    stop();
    win.back();
    expect(onBack).not.toHaveBeenCalled();
  });
});
