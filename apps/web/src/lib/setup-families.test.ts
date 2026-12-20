import { describe, expect, it } from "vitest";
import { emptyFrame, instrumentNode, type InstrumentFrame } from "@eti/ml";
import { onlySetupFamilies, setupFamilies } from "./setup-families";
import type { InputsRecord } from "./setup";

const setup = (counts: Record<string, number>): InputsRecord => ({ counts, connections: {}, extras: [], updatedAt: 0 });
const frame = (ids: string[], unsure: InstrumentFrame["unsure"] = []): InstrumentFrame => ({
  ...emptyFrame(1, false),
  playing: ids.map((id) => {
    // A misspelt id would pass every filter untested, so each one must be a real entry.
    const node = instrumentNode(id);
    if (!node) throw new Error(`unknown instrument ${id}`);
    return { id, depth: node.depth, confidence: 0.8, levelDb: null, calibrated: true };
  }),
  unsure,
});

describe("naming only what the church has", () => {
  it("drops strings for a band of voices, keys, drums and bass", () => {
    const band = setup({ "main-voice": 1, keys: 1, kick: 1, "bass-guitar": 1 });
    const out = onlySetupFamilies(frame(["lead-vocal", "acoustic-piano", "violin", "electric-bass", "kit"], ["strings", "keys"]), band);
    expect(out.playing.map((d) => d.id)).toEqual(["lead-vocal", "acoustic-piano", "electric-bass", "kit"]);
    expect(out.unsure).toEqual(["keys"]);
  });

  it("keeps strings for a church that lists a violin", () => {
    const out = onlySetupFamilies(frame(["violin"]), setup({ "main-voice": 1, violin: 1 }));
    expect(out.playing.map((d) => d.id)).toEqual(["violin"]);
  });

  it("always keeps voices and other sounds such as a crowd", () => {
    const out = onlySetupFamilies(frame(["speech", "crowd"]), setup({ "main-voice": 1, keys: 1 }));
    expect(out.playing.map((d) => d.id)).toEqual(["speech", "crowd"]);
  });

  it("filters nothing when the Setup has no band yet", () => {
    expect(setupFamilies(setup({ "main-voice": 1 }))).toBeNull();
    const f = frame(["violin", "trumpet"]);
    expect(onlySetupFamilies(f, setup({ "main-voice": 1 }))).toBe(f);
  });
});
