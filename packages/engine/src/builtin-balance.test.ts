import { describe, expect, it } from "vitest";
import { NO_VOICE_RANGE, judgeBuiltIn, type PartLevels } from "./builtin-balance";
import { BALANCE_TARGETS } from "./targets";

const sure = (db: number) => ({ db, playing: true, confidence: 0.9 });

describe("built-in balance with a voice", () => {
  it("reads every part against the voice and finds the part over its range", () => {
    const levels: PartLevels = { voice: sure(80), keys: sure(84), guitar: sure(74), drums: sure(75) };
    const r = judgeBuiltIn(levels, "worship")!;
    expect(r.reference).toBe("main-voice");
    expect(r.relativeDb.keys).toBeCloseTo(4);
    const high = BALANCE_TARGETS.worship.keys!.high;
    expect(r.offDb.keys).toBeCloseTo(4 - high);
    expect(r.offDb.guitar).toBe(0);
    expect(r.dominant).toEqual({ group: "keys", overDb: 4 - high });
  });

  it("calls a part lost under the voice as under its range", () => {
    const r = judgeBuiltIn({ voice: sure(80), guitar: sure(60) }, "praise")!;
    expect(r.offDb.guitar).toBeLessThan(0);
    expect(r.dominant).toBeNull();
  });

  it("gives no call on a part the splitter is unsure of, but still reads it", () => {
    const r = judgeBuiltIn({ voice: sure(80), keys: { db: 90, playing: true, confidence: 0.3 } }, "worship")!;
    expect(r.relativeDb.keys).toBeCloseTo(10);
    expect(r.offDb.keys).toBeNull();
    expect(r.dominant).toBeNull();
  });
});

describe("built-in balance with no voice", () => {
  it("reads each part against the rest of the band, so keys swamping the band is caught", () => {
    const levels: PartLevels = { voice: { db: 0, playing: false, confidence: 0.9 }, keys: sure(90), guitar: sure(76), drums: sure(77), bass: sure(74) };
    const r = judgeBuiltIn(levels, "worship")!;
    const rest = 10 * Math.log10(10 ** 7.6 + 10 ** 7.7 + 10 ** 7.4);
    expect(r.relativeDb.keys).toBeCloseTo(90 - rest);
    expect(r.offDb.keys).toBeCloseTo(90 - rest - NO_VOICE_RANGE.high);
    expect(r.dominant?.group).toBe("keys");
  });

  it("finds nothing wrong in an even instrumental", () => {
    const r = judgeBuiltIn({ keys: sure(80), guitar: sure(79), drums: sure(80), bass: sure(77) }, "praise")!;
    for (const v of Object.values(r.offDb)) expect(v).toBe(0);
  });

  it("lets keys lead when the moment is keys alone", () => {
    const r = judgeBuiltIn({ keys: sure(86), bass: sure(76) }, "solo-keys")!;
    expect(r.offDb.keys).toBe(0);
  });

  it("says nothing for one part alone with no voice, since there is nothing to read it against", () => {
    expect(judgeBuiltIn({ keys: sure(80) }, "worship")).toBeNull();
  });

  it("says nothing during speaking when the voice is not there, and nothing in silence", () => {
    expect(judgeBuiltIn({ keys: sure(80), drums: sure(80) }, "speaking")).toBeNull();
    expect(judgeBuiltIn({ voice: sure(80), keys: sure(80) }, "silence-crowd")).toBeNull();
  });
});
