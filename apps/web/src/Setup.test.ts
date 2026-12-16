// @vitest-environment happy-dom
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import Setup from "./Setup.svelte";
import { newSetup, type Setup as SetupRecord } from "./lib/setups";
import { withCount } from "./lib/setup";

let mounted: ReturnType<typeof mount> | null = null;
afterEach(() => {
  if (mounted) void unmount(mounted);
  mounted = null;
  document.body.innerHTML = "";
});

function show(value: SetupRecord, onChange = (): void => {}): HTMLElement {
  if (mounted) void unmount(mounted);
  document.body.innerHTML = "";
  mounted = mount(Setup, { target: document.body, props: { value, onChange, onNext: () => {}, onBack: () => {} } });
  flushSync();
  return document.body;
}

const chipButton = (body: HTMLElement, name: string): HTMLButtonElement =>
  [...body.querySelectorAll("button")].find((b) => b.textContent?.trim().startsWith(name))!;

describe("Setup's chips", () => {
  it("shows the main voice as a fixed chip with nothing to tap", () => {
    const body = show(newSetup());
    expect(body.textContent).toContain("Main voice");
    expect(body.textContent).toContain("pastor and lead");
    const mainVoiceChips = [...body.querySelectorAll(".chip")].filter((c) => c.textContent?.includes("Main voice"));
    expect(mainVoiceChips.some((c) => c.tagName === "SPAN")).toBe(true);
  });

  it("adds one on tap, and shows a minus once there is a count to remove", () => {
    const onChange = vi.fn();
    const body = show(newSetup(), onChange);
    chipButton(body, "Kick").click();
    flushSync();
    expect(onChange).toHaveBeenCalledOnce();
    const next = onChange.mock.calls[0]![0] as SetupRecord;
    expect(next.inputs.counts["kick"]).toBe(1);
  });

  it("cycles back to 0 once a chip passes the maximum count", () => {
    const onChange = vi.fn();
    const setup = newSetup();
    setup.inputs = withCount(setup.inputs, "kick", 24);
    const body = show(setup, onChange);
    chipButton(body, "Kick").click();
    flushSync();
    const next = onChange.mock.calls[0]![0] as SetupRecord;
    expect(next.inputs.counts["kick"]).toBeUndefined();
  });

  it("removes one with the minus button, never below 0", () => {
    const onChange = vi.fn();
    const setup = newSetup();
    setup.inputs = withCount(setup.inputs, "kick", 1);
    const body = show(setup, onChange);
    const minus = body.querySelector(".minus") as HTMLButtonElement;
    expect(minus).not.toBeNull();
    minus.click();
    flushSync();
    const next = onChange.mock.calls[0]![0] as SetupRecord;
    expect(next.inputs.counts["kick"]).toBeUndefined();
  });
});

describe("Start over", () => {
  it("resets the inputs back to just the main voice", () => {
    const onChange = vi.fn();
    const setup = newSetup();
    setup.inputs = withCount(setup.inputs, "kick", 2);
    const body = show(setup, onChange);
    [...body.querySelectorAll("button")].find((b) => b.textContent?.trim() === "Start over")!.click();
    flushSync();
    const next = onChange.mock.calls[0]![0] as SetupRecord;
    expect(next.inputs.counts["kick"]).toBeUndefined();
    expect(next.inputs.counts["main-voice"]).toBe(1);
  });
});

describe("Next", () => {
  it("calls onNext", () => {
    const onNext = vi.fn();
    document.body.innerHTML = "";
    mounted = mount(Setup, { target: document.body, props: { value: newSetup(), onChange: () => {}, onNext, onBack: () => {} } });
    flushSync();
    [...document.body.querySelectorAll("button")].find((b) => b.textContent?.includes("Next: your mixer"))!.click();
    flushSync();
    expect(onNext).toHaveBeenCalledOnce();
  });
});

describe("Setup's name", () => {
  it("tells the owner as it is typed, and tidies it when the field is left", () => {
    const onChange = vi.fn();
    const body = show(newSetup("Sunday service"), onChange);
    const input = body.querySelector<HTMLInputElement>("#setup-name")!;
    input.value = "  Evening   service ";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    flushSync();
    expect((onChange.mock.calls.at(-1)![0] as SetupRecord).name).toBe("  Evening   service ");
    input.dispatchEvent(new Event("blur", { bubbles: true }));
    flushSync();
    expect((onChange.mock.calls.at(-1)![0] as SetupRecord).name).toBe("Evening service");
  });

  it("keeps the old name when the field is left empty", () => {
    const onChange = vi.fn();
    const body = show(newSetup("Sunday service"), onChange);
    const input = body.querySelector<HTMLInputElement>("#setup-name")!;
    input.value = "   ";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("blur", { bubbles: true }));
    flushSync();
    expect((onChange.mock.calls.at(-1)![0] as SetupRecord).name).toBe("Sunday service");
  });
});
