import { describe, expect, it, vi } from "vitest";
vi.mock("../splitter-worker.ts?worker", () => ({ default: class {} }));
import { readingFrom, type SplitterReading } from "@eti/ml";
import { builtInBalance, momentFrom, partLevelsFrom, splitterSwitchOn } from "./splitter";

/** A reading with these part levels (voice, keys, guitar, drums, bass, other), the rest, and one sure moment. */
function reading(levels: number[], rest = 40, moment = 1, sure = 0.9): SplitterReading {
  const m = new Float32Array(5).fill((1 - sure) / 4);
  m[moment] = sure;
  return readingFrom(new Float32Array([...levels, rest]), m, new Float32Array([0, 1, 0, 0]));
}

describe("the splitter switch", () => {
  it("is off unless set to on", () => {
    expect(splitterSwitchOn(null)).toBe(false);
    expect(splitterSwitchOn({ getItem: () => null })).toBe(false);
    expect(splitterSwitchOn({ getItem: () => "on" })).toBe(true);
    expect(
      splitterSwitchOn({
        getItem: () => {
          throw new Error("blocked");
        },
      }),
    ).toBe(false);
  });
});

describe("part levels from the splitter", () => {
  it("waits for three readings", () => {
    const r = reading([70, 66, 60, 64, 62, 20]);
    expect(partLevelsFrom([r, r])).toEqual({});
  });

  it("gives full confidence to a steady part and less to a moving one", () => {
    const levels = partLevelsFrom([reading([70, 64, 60, 64, 62, 20]), reading([70, 67, 60, 64, 62, 20]), reading([70, 64, 60, 64, 62, 20])]);
    // The voice holds, though the room under it rises a little with the keys.
    expect(levels.voice?.confidence).toBeGreaterThan(0.85);
    // Keys moved 3 dB against the room: half of the 6 dB that leaves no confidence.
    expect(levels.keys?.confidence).toBeLessThan(0.6);
    expect(levels.keys?.confidence).toBeGreaterThan(0.4);
  });

  it("counts a part far under the room as not playing", () => {
    const r = reading([70, 66, 60, 64, 62, 20]);
    const levels = partLevelsFrom([r, r, r]);
    expect(levels.other?.playing).toBe(false);
    expect(levels.keys?.playing).toBe(true);
  });
});

describe("the moment from the splitter", () => {
  it("names a moment it is sure of and nothing otherwise", () => {
    const sure = reading([70, 66, 60, 64, 62, 20], 40, 1, 0.9);
    expect(momentFrom([sure, sure, sure])).toBe("praise");
    const unsure = reading([70, 66, 60, 64, 62, 20], 40, 1, 0.4);
    expect(momentFrom([unsure, unsure, unsure])).toBeNull();
  });
});

describe("built-in balance from the splitter", () => {
  it("judges keys swamping the voice", () => {
    const r = reading([66, 76, 55, 60, 60, 20], 40, 0);
    const balance = builtInBalance([r, r, r]);
    expect(balance).not.toBeNull();
    expect((balance?.offDb.keys ?? 0) > 0).toBe(true);
  });
});
