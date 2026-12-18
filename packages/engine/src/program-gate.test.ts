import type { Moment } from "@eti/ml";
import { describe, expect, it } from "vitest";
import type { InstrumentState } from "./instrument-tracker";
import { createProgramGate, type ProgramGate } from "./program-gate";

const heard = (id: InstrumentState["id"], present: boolean | null = true): InstrumentState[] => [{ id, score: 0.5, present }];
const none: InstrumentState[] = [{ id: "speech", score: 0, present: false }];

/** Feeds `seconds` of frames, one every 100 ms, and returns the last state. */
function feed(gate: ProgramGate, t0: number, seconds: number, over: Partial<Parameters<ProgramGate["update"]>[0]> & { db: number }) {
  let state = gate.state();
  const { db, ...rest } = over;
  for (let i = 0; i < seconds * 10; i++) {
    state = gate.update({ timeSeconds: t0 + (i + 1) * 0.1, leqFramesDbfs: [db], excluded: false, moment: "worship" as Moment, momentConfirmed: true, instruments: heard("singing"), ...rest });
  }
  return state;
}

/**
 * A gate that has heard a quiet room for 20 seconds, so it has a floor of -70. A real room moves a little, which is
 * what lets the floor tell a quiet stretch from a level that never changed: one frame in ten sits at -70, the rest at -62.
 */
function roomGate(): ProgramGate {
  const g = createProgramGate();
  for (let i = 0; i < 200; i++) {
    g.update({ timeSeconds: (i + 1) * 0.1, leqFramesDbfs: [i % 10 === 0 ? -70 : -62], excluded: false, moment: "silence-crowd", momentConfirmed: true, instruments: none });
  }
  return g;
}

describe("program gate", () => {
  it("is closed with no floor yet", () => {
    const g = createProgramGate();
    expect(feed(g, 0, 3, { db: -40 }).reason).toBe("no-floor");
    expect(g.state().programPresent).toBe(false);
  });

  it("stays closed in a quiet room however long it listens", () => {
    const g = roomGate();
    const s = feed(g, 20, 120, { db: -70, moment: "silence-crowd", instruments: none });
    expect(s.programPresent).toBe(false);
  });

  it("opens only after two seconds of music, not on a short burst", () => {
    const g = roomGate();
    expect(feed(g, 20, 1.5, { db: -50 }).programPresent).toBe(false);
    const g2 = roomGate();
    expect(feed(g2, 20, 2.5, { db: -50 }).programPresent).toBe(true);
    expect(g2.state().overFloorDb).toBeGreaterThanOrEqual(12);
  });

  it("needs 12 dB over the floor, not 10", () => {
    const g = roomGate();
    expect(feed(g, 20, 6, { db: -59 }).reason).toBe("level");
    expect(g.state().programPresent).toBe(false);
    expect(feed(g, 26, 6, { db: -57 }).programPresent).toBe(true);
  });

  it("needs a confirmed moment that is not silence or crowd", () => {
    const g = roomGate();
    expect(feed(g, 20, 6, { db: -45, momentConfirmed: false }).reason).toBe("moment");
    expect(feed(g, 26, 6, { db: -45, moment: "silence-crowd" }).reason).toBe("moment");
    expect(feed(g, 32, 6, { db: -45, moment: null }).reason).toBe("moment");
    expect(g.state().programPresent).toBe(false);
  });

  it("needs the recogniser to hear speech, singing or an instrument, when it is running", () => {
    const g = roomGate();
    expect(feed(g, 20, 8, { db: -45, instruments: none }).reason).toBe("nothing-heard");
    expect(g.state().programPresent).toBe(false);
    expect(feed(g, 28, 3, { db: -45, instruments: heard("keys") }).programPresent).toBe(true);
    // An instrument that cannot be recognised at all is not heard.
    const g2 = roomGate();
    expect(feed(g2, 20, 8, { db: -45, instruments: heard("talking", null) }).programPresent).toBe(false);
  });

  it("with no recogniser the other two conditions stand alone", () => {
    const g = roomGate();
    expect(feed(g, 20, 3, { db: -45, instruments: null }).programPresent).toBe(true);
  });

  it("closes after five seconds without, not before, and counts the closing", () => {
    const g = roomGate();
    feed(g, 20, 5, { db: -45 });
    expect(g.state().programPresent).toBe(true);
    expect(feed(g, 25, 4.5, { db: -70, instruments: none }).programPresent).toBe(true);
    const s = feed(g, 29.5, 1, { db: -70, instruments: none });
    expect(s.programPresent).toBe(false);
    expect(s.closings).toBe(1);
  });

  it("a pause that comes back inside five seconds does not close it", () => {
    const g = roomGate();
    feed(g, 20, 5, { db: -45 });
    feed(g, 25, 3, { db: -70, instruments: none });
    // The level is judged over 3 seconds, so the recovery needs a moment to show.
    expect(feed(g, 28, 4, { db: -45 }).programPresent).toBe(true);
    expect(g.state().closings).toBe(0);
  });

  it("frames that clip or are handled do not pull the floor up", () => {
    const g = roomGate();
    feed(g, 20, 20, { db: -30, excluded: true, moment: "silence-crowd", instruments: none });
    expect(g.state().floorDbfs).toBe(-70);
  });

  describe("starting in the middle of a loud service", () => {
    const sure = (score: number): InstrumentState[] => [{ id: "singing", score, present: true }];

    it("opens on the recogniser alone when no floor is known: confident for 2 seconds", () => {
      const g = createProgramGate();
      expect(feed(g, 0, 1.5, { db: -20, instruments: sure(0.7) }).programPresent).toBe(false);
      const g2 = createProgramGate();
      const s = feed(g2, 0, 2.5, { db: -20, instruments: sure(0.7) });
      expect(s.programPresent).toBe(true);
      expect(s.reason).toBe("recogniser-only");
    });

    it("stays closed when the room check heard only room noise, however sure a stale claim is (Dec 18, keys 99% in silence)", () => {
      const g = createProgramGate();
      const keys: InstrumentState[] = [{ id: "keys", score: 0.99, present: true }];
      const s = feed(g, 0, 20, { db: -62, instruments: keys, moment: "silence-crowd", heard: "room-noise" });
      expect(s.programPresent).toBe(false);
      expect(s.reason).toBe("nothing-heard");
      expect(feed(createProgramGate(), 0, 20, { db: -70, instruments: keys, heard: "silence" }).programPresent).toBe(false);
      // The same claim with the room check reporting music still opens it, so the check only ever closes.
      expect(feed(createProgramGate(), 0, 3, { db: -20, instruments: keys, heard: "music" }).programPresent).toBe(true);
    });

    it("closes within the usual grace once the music stops and the room check hears only noise", () => {
      const g = createProgramGate();
      feed(g, 0, 3, { db: -20, instruments: sure(0.9), heard: "music" });
      expect(g.state().programPresent).toBe(true);
      expect(feed(g, 3, 6, { db: -20, instruments: sure(0.9), heard: "room-noise" }).programPresent).toBe(false);
    });

    it("does not open on a recogniser that is under 0.6 sure", () => {
      const g = createProgramGate();
      expect(feed(g, 0, 10, { db: -20, instruments: sure(0.5) }).programPresent).toBe(false);
    });

    it("stays closed without a recogniser: nothing else can say it is music", () => {
      const g = createProgramGate();
      expect(feed(g, 0, 20, { db: -20, instruments: null }).programPresent).toBe(false);
    });

    it("treats a level that never moved as no quiet seen, however long it goes on", () => {
      const g = createProgramGate();
      feed(g, 0, 30, { db: -20, instruments: sure(0.7) });
      expect(g.floor.quietSeen()).toBe(false);
      expect(g.state().floorDbfs).toBeNull();
    });

    it("uses the soundcheck silence when there is one, and then judges the level as usual", () => {
      const g = createProgramGate();
      g.floor.seed(-70);
      // Loud worship: far over the seeded floor, so the normal conditions open it.
      expect(feed(g, 0, 3, { db: -30 }).reason).toBe("present");
      // A level near the floor is not music, whatever the recogniser says.
      const g2 = createProgramGate();
      g2.floor.seed(-70);
      expect(feed(g2, 0, 6, { db: -66 }).programPresent).toBe(false);
    });

    it("closes after 5 seconds without the recogniser, and every timer then starts again", () => {
      const g = createProgramGate();
      feed(g, 0, 3, { db: -20, instruments: sure(0.7) });
      expect(g.state().programPresent).toBe(true);
      const s = feed(g, 3, 6, { db: -20, instruments: none });
      expect(s.programPresent).toBe(false);
      expect(s.closings).toBe(1);
    });
  });
});
