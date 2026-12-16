import { describe, expect, it } from "vitest";
import fixture from "../fixtures/instrument-frame.json";
import { classIndex } from "./classes";
import { frameFromReadings } from "./instrument-adapter";
import { FAMILIES, INSTRUMENT_NODES, atDepth, childrenOf, deepestReportable, emptyFrame, instrumentNode, pathTo, validateFrame, type InstrumentFrame } from "./instruments";
import { readInstruments } from "./interim";

describe("the hierarchy", () => {
  it("has unique ids and every parent exists", () => {
    const ids = INSTRUMENT_NODES.map((n) => n.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const n of INSTRUMENT_NODES) if (n.parent) expect(instrumentNode(n.parent)).toBeDefined();
  });
  it("has every family, each with at least one instrument", () => {
    for (const f of FAMILIES) expect(childrenOf(f).length).toBeGreaterThan(0);
  });
  it("puts depth in step with the tree: family, then instrument, then part", () => {
    for (const n of INSTRUMENT_NODES) {
      const chain = pathTo(n.id);
      expect(chain.map((c) => c.depth)).toEqual(["family", "instrument", "part"].slice(0, chain.length));
      expect(chain[0]?.id).toBe(n.family);
    }
  });
  it("covers the church list the prompt names", () => {
    for (const id of ["lead-vocal", "choir", "speech", "organ", "synth-pad", "electric-bass", "kick", "snare", "hi-hat", "toms", "crash", "ride", "electronic-kit", "congas", "djembe", "cajon", "shekere", "agogo-cowbell", "gong", "talking-drum", "dundun", "gangan", "trumpet", "trombone", "alto-sax", "tenor-sax", "flugelhorn", "flute", "clarinet", "violin", "viola", "cello", "double-bass", "harmonica", "accordion", "playback", "clapping", "crowd"]) {
      expect(instrumentNode(id), id).toBeDefined();
    }
  });
  it("walks up from a part to its family", () => {
    expect(pathTo("hi-hat").map((n) => n.id)).toEqual(["drums", "kit", "hi-hat"]);
    expect(pathTo("nope")).toEqual([]);
  });
  it("never claims a drum kit part today", () => {
    expect(deepestReportable("kit")).toBe("instrument");
  });
});

describe("a reported frame", () => {
  it("accepts the fixture", () => {
    expect(validateFrame(fixture.frame as InstrumentFrame)).toEqual([]);
  });
  it("rejects a wrong depth, an unknown id, a duplicate and a bad confidence", () => {
    const bad: InstrumentFrame = {
      timeSeconds: 0,
      playing: [
        { id: "kit", depth: "part", confidence: 0.5, levelDb: null, calibrated: false },
        { id: "zither", depth: "instrument", confidence: 0.5, levelDb: null, calibrated: false },
        { id: "choir", depth: "instrument", confidence: 1.5, levelDb: 3, calibrated: false },
        { id: "choir", depth: "instrument", confidence: 0.5, levelDb: null, calibrated: false },
      ],
      unsure: [],
      unknown: false,
    };
    expect(validateFrame(bad).length).toBe(5);
  });
  it("an unknown frame is empty", () => {
    expect(validateFrame(emptyFrame(1))).toEqual([]);
    expect(validateFrame({ ...emptyFrame(1), unsure: ["horns"] })).not.toEqual([]);
  });
  it("cuts a detection back to a shallower depth and never deeper", () => {
    const hat = { id: "hi-hat", depth: "part" as const, confidence: 0.9, levelDb: null, calibrated: true };
    expect(atDepth(hat, "family").id).toBe("drums");
    expect(atDepth(hat, "instrument").id).toBe("kit");
    const kit = atDepth(hat, "instrument");
    expect(atDepth(kit, "part").id).toBe("kit");
  });
});

describe("today's recogniser behind the contract", () => {
  const scores = (map: Record<string, number>): Float32Array => {
    const s = new Float32Array(521).fill(0.001);
    for (const [k, v] of Object.entries(map)) s[classIndex(k)] = v;
    return s;
  };
  it("reports a drum kit as the kit, a voice as a vocal, and horns only as a family", () => {
    const f = frameFromReadings(3, readInstruments(scores({ "Drum kit": 0.7, Singing: 0.6, Trumpet: 0.5 })));
    expect(validateFrame(f)).toEqual([]);
    const ids = f.playing.map((d) => d.id);
    expect(ids).toContain("kit");
    expect(ids).toContain("lead-vocal");
    expect(ids).toContain("horns");
    expect(ids).not.toContain("trumpet");
    expect(f.playing.every((d) => !d.calibrated)).toBe(true);
  });
  it("says not sure when something was faintly heard", () => {
    const f = frameFromReadings(3, readInstruments(scores({ Trumpet: 0.12 })));
    expect(f.playing).toEqual([]);
    expect(f.unsure).toEqual(["horns"]);
  });
  it("reports an empty room as nothing playing, not unknown", () => {
    const f = frameFromReadings(3, readInstruments(scores({})));
    expect(f.unknown).toBe(false);
    expect(f.playing).toEqual([]);
  });
  it("reports unknown when there are no readings", () => {
    expect(frameFromReadings(3, []).unknown).toBe(true);
  });
});
