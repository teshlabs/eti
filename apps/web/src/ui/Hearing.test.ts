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
    expect(text).toContain("Horns: not sure");
  });
  it("says nothing is playing rather than showing a blank", () => {
    expect(show({ timeSeconds: 1, unknown: false, unsure: [], playing: [] })).toContain("Nothing playing yet");
  });
});
