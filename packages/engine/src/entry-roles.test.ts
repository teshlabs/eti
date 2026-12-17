import { describe, expect, it } from "vitest";
import { INSTRUMENT_NODES, INSTRUMENTS } from "@eti/ml";
import { DOMINANT_ROLE_OF, ENTRIES_FOR, ROLE_GROUPS_OF, bankInstruments } from "./entry-roles";
import { heardGroups, voiceHeard } from "./heard";
import type { InstrumentState } from "./instrument-tracker";

const ids = new Set(INSTRUMENT_NODES.map((n) => n.id));
const states = (playing: string[]): InstrumentState[] => INSTRUMENT_NODES.map((n) => ({ id: n.id, score: playing.includes(n.id) ? 0.8 : 0, present: playing.includes(n.id) }));

describe("what the entries mean for the mix", () => {
  it("names only real entries, and covers every word the knowledge bank uses", () => {
    for (const id of [...Object.keys(ROLE_GROUPS_OF), ...Object.keys(DOMINANT_ROLE_OF), ...Object.values(ENTRIES_FOR).flat()]) expect(ids.has(id), id).toBe(true);
    expect(Object.keys(ENTRIES_FOR).sort()).toEqual([...INSTRUMENTS].sort());
  });

  it("tells the bank singing is present when a lead vocal is claimed, and says nothing when the recogniser is off", () => {
    const b = bankInstruments(states(["voices", "lead-vocal"]));
    expect(b.singing).toBe(true);
    expect(b.speech).toBe(false);
    expect(bankInstruments(null)).toEqual({});
  });

  it("a talking drum now counts as heard when the recogniser claims it", () => {
    expect(bankInstruments(states(["percussion", "talking-drum"])).talking).toBe(true);
    expect(heardGroups(states(["percussion", "talking-drum"]))).toEqual(expect.arrayContaining(["perc", "talking"]));
  });

  it("hears a voice from any voice entry", () => {
    expect(voiceHeard(states(["choir"]))).toBe(true);
    expect(voiceHeard(states(["kit"]))).toBe(false);
    expect(voiceHeard(null)).toBeUndefined();
  });
});
