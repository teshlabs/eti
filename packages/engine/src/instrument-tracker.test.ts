import { describe, expect, it } from "vitest";
import type { InstrumentReading } from "@eti/ml";
import { createInstrumentTracker } from "./instrument-tracker";

const reading = (id: InstrumentReading["id"], score: number): InstrumentReading => ({ id, score, present: score >= 0.2 });

describe("instrument tracker", () => {
  it("marks an instrument playing once its score holds up", () => {
    const t = createInstrumentTracker();
    let s = t.state();
    for (let at = 1; at < 10; at += 0.5) s = t.update(at, [reading("kit", 0.6)]);
    expect(s.find((i) => i.id === "kit")?.present).toBe(true);
  });
  it("keeps it marked through a few quiet bars", () => {
    const t = createInstrumentTracker();
    for (let at = 1; at < 10; at += 0.5) t.update(at, [reading("kit", 0.6)]);
    let s = t.state();
    for (let at = 10; at < 12; at += 0.5) s = t.update(at, [reading("kit", 0.0)]);
    expect(s.find((i) => i.id === "kit")?.present).toBe(true);
  });
  it("lets go after a long absence", () => {
    const t = createInstrumentTracker();
    for (let at = 1; at < 10; at += 0.5) t.update(at, [reading("kit", 0.6)]);
    let s = t.state();
    for (let at = 10; at < 30; at += 0.5) s = t.update(at, [reading("kit", 0.0)]);
    expect(s.find((i) => i.id === "kit")?.present).toBe(false);
  });
  it("ignores one stray frame", () => {
    const t = createInstrumentTracker();
    for (let at = 1; at < 10; at += 0.5) t.update(at, [reading("organ", 0.0)]);
    const s = t.update(10, [reading("organ", 0.5)]);
    expect(s.find((i) => i.id === "organ")?.present).toBe(false);
  });
  it("keeps the talking drum as not detectable", () => {
    const t = createInstrumentTracker();
    const s = t.update(1, [{ id: "talking", score: 0, present: null }]);
    expect(s.find((i) => i.id === "talking")?.present).toBeNull();
  });
});
