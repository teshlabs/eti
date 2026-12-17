import { describe, expect, it } from "vitest";
import { emptyFrame, instrumentNode, type InstrumentFrame } from "@eti/ml";
import { createInstrumentTracker } from "./instrument-tracker";

const frame = (t: number, claims: Array<[string, number]>): InstrumentFrame => ({
  ...emptyFrame(t, false),
  playing: claims.map(([id, confidence]) => ({ id, depth: instrumentNode(id)!.depth, confidence, levelDb: null, calibrated: true })),
});

describe("instrument tracker, on the church instrument entries", () => {
  it("marks an entry playing once its claim holds up", () => {
    const t = createInstrumentTracker();
    let s = t.state();
    for (let at = 1; at < 10; at += 0.5) s = t.update(at, frame(at, [["kit", 0.6]]));
    expect(s.find((i) => i.id === "kit")?.present).toBe(true);
  });
  it("a claim on a part counts for the instrument and the family above it", () => {
    const t = createInstrumentTracker();
    let s = t.state();
    for (let at = 1; at < 10; at += 0.5) s = t.update(at, frame(at, [["hi-hat", 0.7]]));
    expect(s.find((i) => i.id === "hi-hat")?.present).toBe(true);
    expect(s.find((i) => i.id === "kit")?.present).toBe(true);
    expect(s.find((i) => i.id === "drums")?.present).toBe(true);
    expect(s.find((i) => i.id === "organ")?.present).toBe(false);
  });
  it("keeps it marked through a few quiet bars", () => {
    const t = createInstrumentTracker();
    for (let at = 1; at < 10; at += 0.5) t.update(at, frame(at, [["kit", 0.6]]));
    let s = t.state();
    for (let at = 10; at < 12; at += 0.5) s = t.update(at, frame(at, []));
    expect(s.find((i) => i.id === "kit")?.present).toBe(true);
  });
  it("lets go after a long absence", () => {
    const t = createInstrumentTracker();
    for (let at = 1; at < 10; at += 0.5) t.update(at, frame(at, [["kit", 0.6]]));
    let s = t.state();
    for (let at = 10; at < 30; at += 0.5) s = t.update(at, frame(at, []));
    expect(s.find((i) => i.id === "kit")?.present).toBe(false);
  });
  it("ignores one stray frame", () => {
    const t = createInstrumentTracker();
    for (let at = 1; at < 10; at += 0.5) t.update(at, frame(at, []));
    const s = t.update(10, frame(10, [["organ", 0.5]]));
    expect(s.find((i) => i.id === "organ")?.present).toBe(false);
  });
  it("says nothing is known while the recogniser cannot judge", () => {
    const t = createInstrumentTracker();
    const s = t.update(1, emptyFrame(1, true));
    expect(s.every((i) => i.present === null)).toBe(true);
  });
});
