// @vitest-environment happy-dom
import { flushSync, mount, unmount } from "svelte";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import Home from "./Home.svelte";
import { newSetup, type Setup } from "./lib/setups";

// happy-dom cancels a leaving sheet's animation when the test unmounts it, which rejects; a no-op animation avoids that noise.
beforeAll(() => {
  Element.prototype.animate = function () {
    return { cancel() {}, finish() {}, pause() {}, play() {}, reverse() {}, finished: Promise.resolve(), onfinish: null, currentTime: 0 } as unknown as Animation;
  };
});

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
    expect(nums).toEqual(["01", "02"]);
  });

  it("is absent with no notes", () => {
    const body = show({ lastNotes: null });
    expect(body.textContent).not.toContain("Before next Sunday");
  });
});

function openSwitcher(body: HTMLElement): void {
  (body.querySelector(".switch") as HTMLButtonElement).click();
  flushSync();
}

describe("Before you start", () => {
  // The bug this catches: the room row read "Room checked" twice, once as its name and once as its note.
  it("says Room checked once, with only what is left of the status beside it", () => {
    const done = show({ hasRoom: true, roomLine: "Room checked" });
    expect(done.textContent?.match(/Room checked/g)?.length).toBe(1);
    const unsure = show({ hasRoom: true, roomLine: "Room checked, results uncertain" });
    expect(unsure.textContent).toContain("Results uncertain");
  });
});

describe("Venue first", () => {
  it("leads with the venue name, and the setup is the line under it", () => {
    const body = show({ venueName: "Grace Chapel" });
    expect(body.querySelector(".name")?.textContent).toBe("Grace Chapel");
    expect(body.textContent).toContain("Main church · Behringer XR18");
  });

  it("keeps setup management off the page until the switcher sheet is opened", () => {
    const body = show({ venueName: "Grace Chapel" });
    expect(body.textContent).not.toContain("Rename");
    expect(body.textContent).not.toContain("Copy this setup");
    openSwitcher(body);
    expect(body.querySelector('[role="dialog"]')?.getAttribute("aria-label")).toBe("Venue and setup");
    expect(body.textContent).toContain("Rename");
  });
});

describe("Your setups", () => {
  it("marks the current setup with a dot, and others with an arrow to switch to them", () => {
    const setups = [newSetup("Main church", 1_700_000_000_000), newSetup("Youth hall", 1_700_000_001_000)];
    const body = show({ currentId: setups[0]!.id }, setups);
    openSwitcher(body);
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
    openSwitcher(body);
    (body.querySelectorAll('[aria-label="Setups"] .lr')[1] as HTMLButtonElement).click();
    expect(onOpenSetup).toHaveBeenCalledWith(setups[1]!.id);
    openSwitcher(body);
    expect(body.textContent).toContain("Add a setup");
    expect(body.textContent).toContain("Delete");
  });
});

describe("Light mode from Home", () => {
  it("puts the Dark and Light switch in the top bar, and leaves settings to the Settings tab", () => {
    show();
    const top = document.querySelector(".top");
    expect(top?.querySelector('[aria-label^="Switch to"]')).not.toBeNull();
    expect(top?.querySelector('[aria-label="About and settings"]')).toBeNull();
  });
});

describe("Setup in the corner", () => {
  it("offers setup in the top corner once the church is set up", () => {
    const onSetup = vi.fn();
    const body = show({ onSetup });
    body.querySelector<HTMLButtonElement>('.top [aria-label="Setup: change it or start over"]')!.click();
    expect(onSetup).toHaveBeenCalledOnce();
  });

  it("leaves it to the checklist before setup is done", () => {
    const body = show({ setupSaved: false });
    expect(body.querySelector('.top [aria-label="Setup: change it or start over"]')).toBeNull();
  });
});

describe("Home's long-run room note", () => {
  it("stays away until there is something to say", () => {
    expect(show().textContent).not.toContain("The room itself");
  });

  it("sits below the Sunday list and never wears the accent, since it is no desk change", () => {
    const body = show({ lastNotes: { startedAt: 1_700_000_000_000, notes: ["Keep the sub down."] }, roomLimit: "Words have been hard to follow in 4 of the last 5 services." });
    const note = body.querySelector(".roomnote");
    expect(note?.textContent).toContain("The room itself");
    expect(note?.textContent).toContain("4 of the last 5 services");
    const list = body.querySelector(".notes");
    expect(list && note && list.compareDocumentPosition(note) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(note?.querySelector(".primary, [data-accent]")).toBeNull();
  });
});
