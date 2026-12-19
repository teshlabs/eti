// @vitest-environment happy-dom
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it } from "vitest";
import type { InstrumentFrame } from "@eti/ml";
import Hearing from "./Hearing.svelte";

let host: HTMLElement | null = null;
let app: ReturnType<typeof mount> | null = null;
function show(frame: InstrumentFrame | null): string {
  host = document.createElement("div");
  document.body.append(host);
  app = mount(Hearing, { target: host, props: { frame } });
  flushSync();
  return host.textContent ?? "";
}
afterEach(() => {
  if (app) void unmount(app);
  host?.remove();
  app = null;
});

describe("Hearing", () => {
  it("says room noise, and names no instrument, when the room check heard nothing musical", () => {
    const text = show({ timeSeconds: 9, unknown: false, unsure: [], playing: [], heard: "room-noise" });
    expect(text).toContain("Room noise");
    expect(text).not.toContain("Keys");
    expect(show({ timeSeconds: 9, unknown: false, unsure: [], playing: [], heard: "silence" })).toContain("Room noise");
  });
  it("says it is still learning when the recogniser cannot judge", () => {
    expect(show(null)).toContain("Still learning the room");
  });
  it("shows each entry at the depth reported, from the contract's own words", () => {
    const text = show({ timeSeconds: 1, unknown: false, unsure: ["horns"], playing: [
      { id: "drums", depth: "family", confidence: 0.6, levelDb: null, calibrated: true },
      { id: "hi-hat", depth: "part", confidence: 0.9, levelDb: null, calibrated: true },
    ] });
    expect(text).toContain("Drums");
    expect(text).toContain("Hi-hat");
    expect(text).toContain("Not sure yet: Horns");
  });
  // The readers list the surest first and the steady list holds parts in their places, so the panel
  // keeps the frame's order; re-sorting it here made rows trade places every half second.
  it("keeps the frame's order and says how sure in a number, not by colour alone", () => {
    const text = show({ timeSeconds: 1, unknown: false, unsure: [], playing: [
      { id: "drums", depth: "family", confidence: 0.6, levelDb: null, calibrated: true },
      { id: "hi-hat", depth: "part", confidence: 0.9, levelDb: null, calibrated: true },
    ] });
    expect(text.indexOf("Drums")).toBeLessThan(text.indexOf("Hi-hat"));
    expect(text).toContain("90%");
    expect(text).toContain("60%");
  });
  it("says nothing is playing rather than showing a blank", () => {
    expect(show({ timeSeconds: 1, unknown: false, unsure: [], playing: [] })).toContain("Nothing playing yet");
  });
});
