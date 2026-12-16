// @vitest-environment happy-dom
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import Home from "./Home.svelte";
import { newSetup, type Setup } from "./lib/setups";

let mounted: ReturnType<typeof mount> | null = null;
afterEach(() => {
  if (mounted) void unmount(mounted);
  mounted = null;
  document.body.innerHTML = "";
});

function show(over: Partial<Record<string, unknown>> = {}, setups: Setup[] = [newSetup("Main church", 1_700_000_000_000)]): HTMLElement {
  if (mounted) void unmount(mounted);
  document.body.innerHTML = "";
  mounted = mount(Home, {
    target: document.body,
    props: {
      setups,
      currentId: setups[0]?.id ?? "",
      mixerLine: "Behringer XR18",
      setupLine: "Main voice",
      setupSaved: true,
      roomLine: "Room checked",
      hasRoom: true,
      asking: false,
      failure: "",
      lastNotes: null,
      resumable: false,
      batteryLow: false,
      onSoundcheck: () => {},
      onListen: () => {},
      onResume: () => {},
      onFinishLeftover: () => {},
      onSetup: () => {},
      onAbout: () => {},
      onOpenSetup: () => {},
      onAddSetup: () => {},
      onRenameSetup: () => {},
      onCopySetup: () => {},
      onDeleteSetup: () => {},
      ...over,
    },
  });
  flushSync();
  return document.body;
}

describe("Home's one call to action", () => {
  it("offers Set up your church when there is no saved setup", () => {
    const body = show({ setupSaved: false });
    expect(body.textContent).toContain("Set up your church");
    expect(body.textContent).not.toContain("Start listening");
  });

  it("offers Start listening, with the picture's line, once a setup and a room check are saved", () => {
    const body = show();
    expect(body.textContent).toContain("Start listening");
    expect(body.textContent).toContain("Put the phone where the people sit.");
  });
});

describe("Before next Sunday", () => {
  it("numbers each note from last service", () => {
    const body = show({ lastNotes: { startedAt: 1_700_000_000_000, notes: ["Ring out the main voice mic.", "Start the keyboard lower."] } });
    expect(body.textContent).toContain("Before next Sunday");
    const nums = [...body.querySelectorAll(".n")].map((n) => n.textContent);
    expect(nums).toEqual(["1", "2"]);
  });

  it("is absent with no notes", () => {
    const body = show({ lastNotes: null });
    expect(body.textContent).not.toContain("Before next Sunday");
  });
});

describe("Your setups", () => {
  it("marks the current setup with a dot, and others with an arrow to switch to them", () => {
    const setups = [newSetup("Main church", 1_700_000_000_000), newSetup("Youth hall", 1_700_000_001_000)];
    const body = show({ currentId: setups[0]!.id }, setups);
    const rows = [...body.querySelectorAll('[aria-label="Setups"] .lr')];
    expect(rows).toHaveLength(2);
    // The current one is marked by a tick and the word, never by colour alone.
    expect(rows[0]!.getAttribute("aria-current")).toBe("true");
    expect(rows[0]!.textContent).toContain("In use");
    expect(rows[1]!.getAttribute("aria-current")).toBeNull();
    expect(rows[1]!.querySelector(".chev")).not.toBeNull();
  });

  it("switches setup on tap, and the management links still work below the list", () => {
    const onOpenSetup = vi.fn();
    const setups = [newSetup("Main church", 1_700_000_000_000), newSetup("Youth hall", 1_700_000_001_000)];
    const body = show({ currentId: setups[0]!.id, onOpenSetup }, setups);
    (body.querySelectorAll('[aria-label="Setups"] .lr')[1] as HTMLButtonElement).click();
    expect(onOpenSetup).toHaveBeenCalledWith(setups[1]!.id);
    expect(body.textContent).toContain("Add a setup");
    expect(body.textContent).toContain("Delete");
  });
});
