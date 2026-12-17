import { describe, expect, it } from "vitest";
import type { AnalysisFrame, InstrumentState } from "@eti/engine";
import { defaultInputs, withCount, withTypicalBand } from "./setup";
import { liveRows } from "./rows";
import { ALL_MOMENTS_COVERED, loudnessSentence } from "./moments";

const inst = (id: InstrumentState["id"], present: boolean | null): InstrumentState => ({ id, score: present ? 0.5 : 0, present });

/** A frame whose bands are flat enough to give a tone view with a chosen boom boost. */
function frameWithBoom(boomBoostDb: number, kicks = 0, punchDb = 0): AnalysisFrame {
  const centres = [50, 63, 80, 100, 125, 160, 200, 250, 315, 400, 500, 630, 800, 1000, 1250, 1600, 2000, 2500, 3150, 4000, 5000, 6300, 8000, 10000, 12500];
  const levelsDb = centres.map((fc) => {
    const target = fc < 160 ? 0 : fc < 400 ? 2 : fc < 1000 ? 0 : fc < 5000 ? -2 : -8;
    return -30 + target + (fc < 160 ? boomBoostDb : 0);
  });
  return { bands: { centres, levelsDb }, lowEnd: { kickCount: kicks, punchDb } } as unknown as AnalysisFrame;
}

describe("live rows", () => {
  const setup = withCount(withCount(withCount(withCount(withTypicalBand(defaultInputs()), "subwoofers", 1), "organ", 1), "electric-guitar", 1), "talking-drum", 1);

  it("shows only what Setup counted", () => {
    const rows = liveRows({ setup: withCount(withCount(setup, "organ", 0), "electric-guitar", 0), instruments: null, frame: null });
    const names = rows.flatMap((g) => g.rows.map((r) => r.name));
    expect(names).not.toContain("Guitar");
    expect(names).not.toContain("Organ");
    expect(names).toContain("Main voice");
    expect(names).toContain("Subwoofers");
  });

  it("calls a sub that is too heavy too loud, from the measured boom zone", () => {
    const rows = liveRows({ setup, instruments: null, frame: frameWithBoom(10) });
    expect(rows[0]?.rows.find((r) => r.id === "subs")?.state).toBe("Too loud");
    expect(liveRows({ setup, instruments: null, frame: frameWithBoom(0) })[0]?.rows.find((r) => r.id === "subs")?.state).toBe("Good");
    expect(liveRows({ setup, instruments: null, frame: frameWithBoom(-10) })[0]?.rows.find((r) => r.id === "subs")?.state).toBe("Too quiet");
  });

  it("judges the kick only from real kick hits", () => {
    expect(liveRows({ setup, instruments: [inst("kit", true)], frame: frameWithBoom(0, 6, 9) })[0]?.rows.find((r) => r.id === "kick")?.state).toBe("Good");
    expect(liveRows({ setup, instruments: [inst("kit", true)], frame: frameWithBoom(0, 6, 3) })[0]?.rows.find((r) => r.id === "kick")?.state).toBe("Too quiet");
    expect(liveRows({ setup, instruments: [inst("kit", true)], frame: frameWithBoom(0, 0, 0) })[0]?.rows.find((r) => r.id === "kick")?.state).toBe("Not sure");
  });

  it("says Not playing when nothing of that kind is heard, and Not sure when it is but its level is unknown", () => {
    const rows = liveRows({ setup, instruments: [inst("acoustic-piano", false), inst("electric-piano", false), inst("synth-pad", false), inst("synth-lead", false), inst("drums", true), inst("speech", true)], frame: null });
    const find = (id: string) => rows.flatMap((g) => g.rows).find((r) => r.id === id);
    expect(find("keys")?.state).toBe("Not playing");
    expect(find("kit")?.state).toBe("Not sure");
    expect(find("main-voice")?.state).toBe("Not sure");
  });

  it("never says a talking drum is not playing: without a pitch bend Etí cannot tell", () => {
    const row = liveRows({ setup, instruments: [inst("talking-drum", false)], frame: null }).flatMap((g) => g.rows).find((r) => r.id === "talking");
    expect(row?.state).toBe("Not sure");
    expect(row?.note).toMatch(/bends its pitch/);
    const heard = liveRows({ setup, instruments: [inst("talking-drum", true)], frame: null }).flatMap((g) => g.rows).find((r) => r.id === "talking");
    expect(heard?.note).toMatch(/^Playing/);
  });

  it("puts the backing voice count in the name", () => {
    expect(liveRows({ setup, instruments: null, frame: null }).flatMap((g) => g.rows).find((r) => r.id === "backing")?.name).toBe("Backing voices (2)");
  });
});

describe("moment words", () => {
  it("offers a button for every moment", () => {
    expect(ALL_MOMENTS_COVERED).toBe(true);
  });
  it("names the moment in the loudness sentence", () => {
    expect(loudnessSentence("just-right", "speaking")).toBe("Just right for speaking");
    expect(loudnessSentence("too-loud", "worship")).toBe("Too loud for worship");
    expect(loudnessSentence("just-right", null)).toBe("Comfortable");
  });
});

describe("live rows while nothing is playing", () => {
  it("every row says Nothing playing, with no level and no bar, whatever the room reads", () => {
    const setup = withCount(withTypicalBand(defaultInputs()), "subwoofers", 1);
    const rows = liveRows({ setup, instruments: [inst("keys", false), inst("kit", false)], frame: frameWithBoom(12, 3, 8), programPresent: false });
    const all = rows.flatMap((g) => g.rows);
    expect(all.length).toBeGreaterThan(4);
    expect(all.every((r) => r.state === "Nothing playing" && r.bar === null)).toBe(true);
    // The same room judged as music reads Too loud on the subwoofers, which is what Daniel saw at 5 am.
    const judged = liveRows({ setup, instruments: [inst("keys", false), inst("kit", false)], frame: frameWithBoom(12, 3, 8), programPresent: true });
    expect(judged.flatMap((g) => g.rows).find((r) => r.id === "subs")?.state).toBe("Too loud");
  });
});
