import { describe, expect, it } from "vitest";
import { PHONE_BASS_LOSS_DB, type AnalysisFrame, type MomentState } from "@eti/engine";
import { createAdvisor } from "./advisor";
import { fixHeadline, fixViews } from "./fixes";
import { learnFromCard, learnFromRow } from "./learn";
import { defaultMixer, profileFor, type MixerRecord } from "./mixer-setup";
import { defaultInputs, withCount } from "./setup";
import type { MeterRow } from "./rows";

const centres = Array.from({ length: 25 }, (_, i) => Math.round(50 * Math.pow(2, i / 3)));
// A room on target while someone speaks, as a phone hears it: the speech shape of the tone zones (engine tone.ts),
// with the deep bass as weak as the phone's small microphone hears it.
const baseLevel = (fc: number): number => (fc < 160 ? -7 - PHONE_BASS_LOSS_DB : fc < 400 ? -1.5 : fc < 1000 ? 0 : fc < 5000 ? -10 : -18);

/** Ten 100 ms blocks at one level, which is what a frame read once a second carries. */
const blocks = (db: number): number[] => Array.from({ length: 10 }, () => db);

function frame(t: number, boomExtra = 0, confidence = 0.9, levelDb = -30): AnalysisFrame {
  return {
    timeSeconds: t,
    guard: { confidence, issues: [], levelDbfs: -30 },
    loudness: { momentaryLufs: -20, shortTermLufs: -20 },
    level: { zSlowDbfs: -30, aSlowDbfs: -30, cSlowDbfs: -28 },
    leqFramesDbfs: blocks(levelDb),
    speechBands: { centres: [], levelsDb: [] },
    leqA: { oneMinute: -30, tenMinute: -30, sixtyMinute: -30 } as unknown as AnalysisFrame["leqA"],
    bands: { centres, levelsDb: centres.map((fc) => -30 + baseLevel(fc) + (fc < 160 ? boomExtra : 0)) },
    lowEnd: { subDb: -40, sustainedDb: -45, peakDb: -35, punchDb: 8, kickCount: 0, coveredSeconds: 3 },
    sibilance: { sibilanceDb: -50, voiceDb: -40, ratioDb: -10 },
    feedback: { timeSeconds: t, status: "clear", tones: [] },
  } as AnalysisFrame;
}

const speech: MomentState = { moment: "speaking", status: "confirmed", shares: {} as MomentState["shares"], heldSeconds: 30, automatic: null };
const quiet: MomentState = { ...speech, moment: "silence-crowd" };
/** The room before the music: the gate judges music against how quiet this room gets, so it listens to the empty room first. */
const ROOM_SECONDS = 12;
const ROOM_DB = -70;
const SPEAKERS = [{ id: "speech" as const, score: 0.9, present: true }];

function mixerWithSubs(): MixerRecord {
  const inputs = withCount(defaultInputs(), "subwoofers", 2);
  return { ...defaultMixer(inputs), gear: { geq: true, subAux: true, comp: false } };
}

function listenToTheRoom(advisor: ReturnType<typeof createAdvisor>, mixer: MixerRecord): void {
  for (let t = 0; t < ROOM_SECONDS; t++) advisor.update({ frame: frame(t, 0, 0.9, ROOM_DB), moment: quiet, instruments: [], offsetDb: 100, doseFraction: 0, room: null, mixer });
}

function run(advisor = createAdvisor(), seconds = 15, boom = 9, confidence = 0.9, mixer = mixerWithSubs()) {
  listenToTheRoom(advisor, mixer);
  let state = advisor.state();
  for (let t = 0; t < seconds; t++) state = advisor.update({ frame: frame(ROOM_SECONDS + t, boom, confidence), moment: speech, instruments: SPEAKERS, offsetDb: 100, doseFraction: 0, room: null, mixer });
  return state;
}

describe("advisor on the phone", () => {
  it("turns a sustained heavy bass into one plain card for the sub", () => {
    const state = run();
    expect(state.status).toBe("advice");
    const card = state.cards[0];
    expect(card?.problemId).toBe("low-end-too-heavy");
    expect(card?.advice.instruction).toMatch(/sub/i);
    expect(card?.advice.instruction.length).toBeLessThanOrEqual(170);
  });

  it("says nothing for a balanced room and nothing at all when the listening cannot be trusted", () => {
    expect(run(createAdvisor(), 15, 0).cards).toEqual([]);
    const unsure = run(createAdvisor(), 15, 9, 0.3);
    expect(unsure.cards).toEqual([]);
    expect(unsure.status).toBe("unsure");
  });

  it("takes a reading about once a second however fast frames arrive", () => {
    const advisor = createAdvisor();
    const mixer = mixerWithSubs();
    listenToTheRoom(advisor, mixer);
    // Ten frames inside the first second count as one reading, so a problem cannot ripen faster than it says.
    for (let i = 0; i < 10; i++) advisor.update({ frame: { ...frame(ROOM_SECONDS + i / 10, 9), leqFramesDbfs: [-30] }, moment: speech, instruments: SPEAKERS, offsetDb: 100, doseFraction: 0, room: null, mixer });
    for (let t = 1; t < 5; t++) advisor.update({ frame: frame(ROOM_SECONDS + t, 9), moment: speech, instruments: SPEAKERS, offsetDb: 100, doseFraction: 0, room: null, mixer });
    expect(advisor.state().cards).toEqual([]);
  });

  it("moves to checking after I did it", () => {
    const advisor = createAdvisor();
    run(advisor);
    const state = advisor.didIt(ROOM_SECONDS + 15);
    expect(state.status).toBe("checking");
    expect(fixViews(state)[0]?.status).toBe("Listening to check…");
  });
});

describe("fix cards", () => {
  it("marks the first card as the one to act on and dims the rest", () => {
    const views = fixViews(run());
    expect(views[0]?.kind).toBe("active");
    expect(views.slice(1).every((v) => v.kind === "waiting")).toBe(true);
    expect(views[0]?.mark).toBe("1");
  });

  it("explains itself when there is nothing to fix", () => {
    expect(fixHeadline(run(createAdvisor(), 15, 0))).toMatch(/nothing to fix/i);
  });
});

describe("learn screen content", () => {
  const mixer = mixerWithSubs();
  const profile = profileFor(mixer);

  it("builds the card's explanation from the bank and names the mixer", () => {
    const card = run().cards[0];
    expect(card).toBeDefined();
    if (!card) return;
    const topic = learnFromCard(card, profile);
    expect(topic.title).toBe(card.title);
    expect(topic.means.length).toBeGreaterThan(20);
    expect(topic.where?.heading).toContain(profile.model);
    expect(topic.where?.steps.length).toBeGreaterThan(1);
    expect(topic.where?.control).toBe("fader");
    expect(topic.where?.direction).toBe("down");
    // The XR18 is run from an app, so the screen says which one to open.
    expect(topic.where?.heading).toContain(profile.app ?? "no app");
  });

  it("explains a Too loud sub row from the bank even before a card exists", () => {
    const row: MeterRow = { id: "subs", name: "Subwoofers", state: "Too loud", bar: null, note: null };
    const topic = learnFromRow(row, profile, []);
    expect(topic.stateWord).toBe("Too loud");
    expect(topic.where).toBeNull();
    expect(topic.means).toMatch(/bass/i);
  });

  it("gives an honest answer for a row Etí cannot judge", () => {
    const row: MeterRow = { id: "guitar", name: "Guitar", state: "Not sure", bar: null, note: "Playing. Etí cannot tell how loud it is on its own yet." };
    const topic = learnFromRow(row, profile, []);
    expect(topic.means).toContain("cannot tell");
    expect(topic.where).toBeNull();
  });
});

describe("advisor in a quiet room", () => {
  it("gives no card for a bass-heavy room while nothing is playing, and opens once the music is on", () => {
    const advisor = createAdvisor();
    const mixer = mixerWithSubs();
    // A heavy low end for a minute, as mic noise and a hand on the phone read, with no music heard.
    let state = advisor.state();
    for (let t = 0; t < 60; t++) state = advisor.update({ frame: frame(t, 12, 0.9, ROOM_DB), moment: quiet, instruments: [], offsetDb: 100, doseFraction: 0, room: null, mixer });
    expect(state.cards).toEqual([]);
    expect(advisor.program().programPresent).toBe(false);
    // The same low end, with a service playing over it.
    for (let t = 60; t < 90; t++) state = advisor.update({ frame: frame(t, 12), moment: speech, instruments: SPEAKERS, offsetDb: 100, doseFraction: 0, room: null, mixer });
    expect(advisor.program().programPresent).toBe(true);
    expect(state.cards[0]?.problemId).toBe("low-end-too-heavy");
  });

  it("calls thumps with no voice a handled phone", () => {
    const advisor = createAdvisor();
    const mixer = mixerWithSubs();
    listenToTheRoom(advisor, mixer);
    const thump = (t: number, n: number): AnalysisFrame => ({ ...frame(t, 0, 0.9, ROOM_DB), lowEnd: { subDb: -40, sustainedDb: -45, peakDb: -35, punchDb: 8, kickCount: n, coveredSeconds: 3 } });
    advisor.update({ frame: thump(ROOM_SECONDS, 0), moment: quiet, instruments: [{ id: "speech", score: 0, present: false }], offsetDb: 100, doseFraction: 0, room: null, mixer });
    advisor.update({ frame: thump(ROOM_SECONDS + 1, 2), moment: quiet, instruments: [{ id: "speech", score: 0, present: false }], offsetDb: 100, doseFraction: 0, room: null, mixer });
    expect(advisor.extraGuardIssues()).toEqual(["handling"]);
  });
});
