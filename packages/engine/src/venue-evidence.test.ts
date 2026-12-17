import { describe, expect, it } from "vitest";
import { emptyFrame, type InstrumentFrame } from "@eti/ml";
import type { BalanceReading } from "./balance";
import { withVenueEvidence } from "./venue-evidence";

function reading(relativeDb: BalanceReading["relativeDb"], trusted = true): BalanceReading {
  return { reference: "main-voice", relativeDb, offDb: {}, dominant: null, confidence: 0.7, trusted };
}

function frame(unsure: InstrumentFrame["unsure"]): InstrumentFrame {
  return { ...emptyFrame(3, false), playing: [{ id: "lead-vocal", depth: "instrument", confidence: 0.9, levelDb: null, calibrated: true }], unsure };
}

describe("withVenueEvidence", () => {
  it("settles a family the recogniser was not sure of when its taught input stands in the mix", () => {
    const out = withVenueEvidence(frame(["horns", "keys"]), reading({ "main-voice": 0, horns: -6, keys: -25 }));
    expect(out.playing.map((d) => d.id)).toEqual(["lead-vocal", "horns"]);
    expect(out.playing[1]).toMatchObject({ depth: "family", calibrated: false });
    expect(out.unsure).toEqual(["keys"]);
  });

  it("never touches what the recogniser already said", () => {
    const f = frame([]);
    expect(withVenueEvidence(f, reading({ "main-voice": 0, kit: 0 }))).toBe(f);
  });

  it("says nothing on an untrusted estimate, no line check, or an unknown frame", () => {
    const f = frame(["horns"]);
    expect(withVenueEvidence(f, reading({ horns: 0 }, false))).toBe(f);
    expect(withVenueEvidence(f, null)).toBe(f);
    const unknown = { ...emptyFrame(3, true), unsure: ["horns" as const] };
    expect(withVenueEvidence(unknown, reading({ horns: 0 }))).toBe(unknown);
  });
});
