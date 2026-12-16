// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";
import { watchKeyboard } from "./keyboard";

describe("watchKeyboard", () => {
  it("scrolls a focused field to the middle once the window has resized", () => {
    document.body.innerHTML = '<input id="a"><button id="b"></button>';
    const input = document.getElementById("a") as HTMLInputElement;
    input.scrollIntoView = vi.fn();
    const later: Array<() => void> = [];
    const stop = watchKeyboard(document, null, (run) => later.push(run));
    input.focus();
    expect(input.scrollIntoView).not.toHaveBeenCalled();
    later.forEach((run) => run());
    expect(input.scrollIntoView).toHaveBeenCalledWith({ block: "center", behavior: "auto" });
    stop();
  });

  it("ignores things that are not fields, and stops listening", () => {
    document.body.innerHTML = '<button id="b"></button>';
    const later: Array<() => void> = [];
    const stop = watchKeyboard(document, null, (run) => later.push(run));
    document.getElementById("b")!.focus();
    expect(later).toHaveLength(0);
    stop();
    document.body.innerHTML = '<input id="c">';
    document.getElementById("c")!.focus();
    expect(later).toHaveLength(0);
  });
});
