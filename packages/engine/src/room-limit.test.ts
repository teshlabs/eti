import { describe, expect, it } from "vitest";
import { getProblem } from "@eti/knowledge";
import { roomLimitAdvice, speechEcho, ROOM_LIMIT_WINDOW, type ServiceProblems } from "./room-limit";
import type { RoomSummary } from "./room";

const room = (over: Partial<RoomSummary> = {}): RoomSummary => ({
  rt60Seconds: 1,
  rt60ByOctave: [125, 250, 500, 1000, 2000, 4000].map((centreHz) => ({ centreHz, rt60Seconds: 1 })),
  bassBuildUp: null,
  ringRisks: [],
  bassBalanceDb: 0,
  brightnessDb: 0,
  reliable: true,
  passesHeard: 3,
  centres: [],
  levelsDb: [],
  ...over,
});
const echoRoom = (rt: number): RoomSummary => room({ rt60Seconds: rt, rt60ByOctave: [125, 250, 500, 1000, 2000, 4000].map((centreHz) => ({ centreHz, rt60Seconds: rt })) });

const service = (problems: Record<string, number> = {}, rings: Array<number | null> = [], durationSeconds = 5400): ServiceProblems => ({
  durationSeconds,
  problemSeconds: problems,
  rings: rings.map((hz) => ({ hz })),
});
const repeat = (n: number, make: () => ServiceProblems): ServiceProblems[] => Array.from({ length: n }, make);

describe("roomLimitAdvice", () => {
  it("every problem it watches is in the bank, so a renamed problem cannot silently switch the note off", () => {
    for (const id of ["too-much-echo-for-speech", "pastor-speech-unclear", "choir-unclear", "room-ringing-after-notes", "boomy-room-mode", "lowmid-buildup", "sub-too-heavy", "kick-bass-fight"]) {
      expect(getProblem(id), id).toBeDefined();
    }
  });

  it("says nothing before three services, however bad they were", () => {
    expect(roomLimitAdvice(echoRoom(2.4), repeat(2, () => service({ "pastor-speech-unclear": 1200 })))).toBeNull();
  });

  it("names the room when words blur Sunday after Sunday and the echo was measured long", () => {
    const advice = roomLimitAdvice(echoRoom(2.2), [...repeat(4, () => service({ "pastor-speech-unclear": 600 })), service()]);
    expect(advice?.kind).toBe("echo");
    expect(advice?.seen).toBe(4);
    expect(advice?.looked).toBe(5);
    expect(advice?.sentence).toContain("4 of the last 5 services");
    expect(advice?.sentence).toContain("2.2 s");
    expect(advice?.sentence).toMatch(/panels|curtains|carpet/);
  });

  it("does not blame a room whose echo is short; an unclear pastor there is a mic or mix problem", () => {
    expect(roomLimitAdvice(echoRoom(0.9), repeat(5, () => service({ "pastor-speech-unclear": 900, "too-much-echo-for-speech": 900 })))).toBeNull();
  });

  it("without a room check, only problems that already name the echo count", () => {
    expect(roomLimitAdvice(null, repeat(5, () => service({ "pastor-speech-unclear": 900 })))).toBeNull();
    const advice = roomLimitAdvice(null, repeat(3, () => service({ "too-much-echo-for-speech": 300 })));
    expect(advice?.kind).toBe("echo");
    expect(advice?.sentence).not.toMatch(/measured/);
  });

  it("an uncertain room check is not used as evidence", () => {
    expect(roomLimitAdvice(room({ ...echoRoom(2.4), reliable: false }), repeat(4, () => service({ "pastor-speech-unclear": 900 })))).toBeNull();
  });

  it("a brief problem does not count: under a minute and under a tenth of the service", () => {
    expect(roomLimitAdvice(echoRoom(2.2), repeat(5, () => service({ "pastor-speech-unclear": 40 })))).toBeNull();
    // A short service where the same 40 s is more than a tenth does count.
    expect(roomLimitAdvice(echoRoom(2.2), repeat(3, () => service({ "pastor-speech-unclear": 40 }, [], 300)))).not.toBeNull();
  });

  it("only the last six services count, so a room that was treated stops being blamed", () => {
    const treated = [...repeat(ROOM_LIMIT_WINDOW, () => service()), ...repeat(6, () => service({ "too-much-echo-for-speech": 900 }))];
    expect(roomLimitAdvice(echoRoom(2.2), treated)).toBeNull();
  });

  it("points at the bass build-up the room check found when the low end keeps going wrong", () => {
    const boomy = room({ bassBuildUp: { hz: 80, aboveNeighboursDb: 8 } });
    const advice = roomLimitAdvice(boomy, repeat(3, () => service({ "boomy-room-mode": 400 })));
    expect(advice?.kind).toBe("bass");
    expect(advice?.sentence).toContain("80 Hz");
    expect(advice?.sentence).toMatch(/bass traps/);
  });

  it("a muddy low end in a room with no strong build-up stays a mixing problem", () => {
    expect(roomLimitAdvice(room({ bassBuildUp: { hz: 80, aboveNeighboursDb: 4.5 } }), repeat(5, () => service({ "lowmid-buildup": 900 })))).toBeNull();
    expect(roomLimitAdvice(room(), repeat(5, () => service({ "boomy-room-mode": 900 })))).toBeNull();
  });

  it("feedback that keeps ringing in the band the room throws back is called out, a third of an octave either way", () => {
    const ringy = room({ ringRisks: [{ hz: 2500, aboveNeighboursDb: 6 }] });
    const advice = roomLimitAdvice(ringy, [service({}, [2400]), service({}, [2700, null]), service({}, [2500]), service({}, [800])]);
    expect(advice?.kind).toBe("ring");
    expect(advice?.seen).toBe(3);
    expect(advice?.sentence).toContain("2.5 kHz");
  });

  it("rings that wander across the spectrum are not the room", () => {
    const ringy = room({ ringRisks: [{ hz: 2500, aboveNeighboursDb: 6 }] });
    expect(roomLimitAdvice(ringy, [service({}, [1000]), service({}, [4000]), service({}, [630]), service({}, [2500])])).toBeNull();
  });

  it("gives one note only, the one seen most often", () => {
    const both = room({ ...echoRoom(2.0), bassBuildUp: { hz: 100, aboveNeighboursDb: 9 } });
    const advice = roomLimitAdvice(both, [
      ...repeat(3, () => service({ "pastor-speech-unclear": 600, "boomy-room-mode": 600 })),
      ...repeat(2, () => service({ "boomy-room-mode": 600 })),
    ]);
    expect(advice?.kind).toBe("bass");
    expect(advice?.seen).toBe(5);
  });
});

describe("speechEcho", () => {
  it("averages 500 Hz to 2 kHz and ignores the bass octaves, where long echo is normal", () => {
    const r = room({ rt60Seconds: 3, rt60ByOctave: [{ centreHz: 125, rt60Seconds: 4 }, { centreHz: 500, rt60Seconds: 1.5 }, { centreHz: 1000, rt60Seconds: 1.7 }, { centreHz: 2000, rt60Seconds: 1.6 }] });
    expect(speechEcho(r)).toBeCloseTo(1.6, 6);
  });

  it("falls back to the single figure for rooms saved before the octaves were kept", () => {
    const old = room({ rt60Seconds: 1.9 });
    delete old.rt60ByOctave;
    expect(speechEcho(old)).toBe(1.9);
  });
});
