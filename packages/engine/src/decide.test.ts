import { describe, expect, it } from "vitest";
import { getProfile } from "@eti/mixers";
import { MAX_CHECK_WINDOW_SECONDS, METRICS, PROBLEMS, type ChannelInfo, type MixContext, type Problem, type Situation } from "@eti/knowledge";
import { NO_KNOB_NOTE, checkWindow, createDecider, type DecideInput, type Decider } from "./decide";

const CHANNELS: ChannelInfo[] = [
  { n: 1, role: "pastor", name: "Pastor mic" },
  { n: 2, role: "lead", name: "Lead vocal" },
  { n: 3, role: "keys", name: "Keyboard" },
  { n: 4, role: "kit", name: "Drum kit" },
];
const context = (id = "behringer-xr18"): MixContext => ({ profile: getProfile(id)!, channels: CHANNELS, gear: { geq: true, subAux: true, comp: false }, moment: "speaking" });

function sit(metrics: Record<string, number | null> = {}, flags: Record<string, boolean> = {}, over: Partial<Situation> = {}): Situation {
  return { metrics, flags: { "mixer.digital": true, "gear.geq": true, ...flags }, moment: "speaking", instruments: {}, ...over };
}

/** Run a situation for some seconds, one reading a second, and return the last state. */
function run(d: Decider, from: number, seconds: number, make: (t: number) => Situation, extra: Partial<DecideInput> = {}) {
  let state = d.state();
  for (let t = from; t < from + seconds; t++) state = d.update({ timeSeconds: t, situation: make(t), context: context(), confidence: 0.9, momentConfirmed: true, ...extra });
  return state;
}

const heavySub = (boom = 8) => sit({ "zone.boom.dev_db": boom });

describe("deciding what to say", () => {
  it("says nothing is wrong when nothing is", () => {
    const state = run(createDecider(), 0, 20, () => sit());
    expect(state.status).toBe("quiet");
    expect(state.cards).toEqual([]);
  });

  it("waits for a problem to last before raising it", () => {
    const d = createDecider();
    expect(run(d, 0, 6, () => heavySub()).cards).toHaveLength(0);
    const state = run(d, 6, 6, () => heavySub());
    expect(state.status).toBe("advice");
    expect(state.cards[0]?.problemId).toBe("low-end-too-heavy");
    expect(state.cards[0]?.advice.instruction).toBe("Reduce the sub a little.");
  });

  it("moves on to the next fix when the first has no knob that reaches, instead of turning the wrong one", () => {
    // Boxy mids: the first fix is a channel EQ cut at 500 Hz. The MG has no knob there, so the next is the graphic EQ.
    const boxy = () => sit({ "zone.body.dev_db": 6 }, { "gear.geq": true }, { instruments: { speech: true } });
    const d = createDecider();
    const state = run(d, 0, 12, boxy, {});
    const mg = createDecider();
    let last = mg.state();
    for (let t = 0; t < 12; t++) last = mg.update({ timeSeconds: t, situation: boxy(), context: { ...context("yamaha-mg"), channels: [{ n: 1, role: "main-voice", name: "Main voice" }] }, confidence: 0.9, momentConfirmed: true });
    const first = state.cards[0]?.advice.fix;
    const onMg = last.cards[0]?.advice.fix;
    expect(first?.control).toBe("channel.eq");
    expect(onMg?.control).toBe("main.geq");
    expect(last.cards[0]?.advice.instruction).not.toMatch(/MID/);
  });

  it("with no knob on this desk for a sound, shows the problem as having no knob and offers no card", () => {
    // A hand-built problem whose only fix is an EQ cut at 500 Hz on the main voice, which an MG has no knob for.
    const real = PROBLEMS.find((p) => p.id === "boxy-mids") as Problem;
    const onlyEq: Problem = { ...real, fixes: { "voice-mic-boxy": [{ control: "channel.eq", channel_of: "main-voice", action: "cut", freq_hz: 500, amount_db: 3 }], "mix-boxy": [{ control: "channel.eq", channel_of: "main-voice", action: "cut", freq_hz: 500, amount_db: 3 }] } };
    const mgContext = { ...context("yamaha-mg"), channels: [{ n: 1, role: "main-voice", name: "Main voice" }] };
    const d = createDecider({ problems: [onlyEq] });
    let last = d.state();
    for (let t = 0; t < 12; t++) last = d.update({ timeSeconds: t, situation: sit({ "zone.body.dev_db": 6 }, {}, { instruments: { speech: true } }), context: mgContext, confidence: 0.9, momentConfirmed: true });
    expect(last.cards).toEqual([]);
    expect(last.noKnob.map((n) => n.problemId)).toEqual(["boxy-mids"]);
    expect(last.noKnob[0]?.note).toBe(NO_KNOB_NOTE);
    expect(NO_KNOB_NOTE).toBe("Your mixer has no knob for this sound");
    // The same problem on a desk whose EQ sweeps is a normal card.
    const xr = createDecider({ problems: [onlyEq] });
    let xrState = xr.state();
    for (let t = 0; t < 12; t++) xrState = xr.update({ timeSeconds: t, situation: sit({ "zone.body.dev_db": 6 }, {}, { instruments: { speech: true } }), context: { ...context("behringer-xr18"), channels: mgContext.channels }, confidence: 0.9, momentConfirmed: true });
    expect(xrState.cards).toHaveLength(1);
    expect(xrState.noKnob).toEqual([]);
  });

  it("gives no advice while the listening cannot be trusted", () => {
    const state = run(createDecider(), 0, 20, () => heavySub(), { confidence: 0.3 });
    expect(state.status).toBe("unsure");
    expect(state.cards).toEqual([]);
  });

  it("puts feedback first, however big the rest is", () => {
    const d = createDecider();
    const state = run(d, 0, 12, () => sit({ "zone.boom.dev_db": 14, "feedback.risk": 1, "feedback.freq_hz": 2500 }, { "feedback.ringing": true }));
    expect(state.cards[0]?.problemId).toBe("feedback-active");
  });

  it("turns nothing up while a mic is ringing or about to", () => {
    const d = createDecider();
    // The sound is thin (its fixes all raise something) and a monitor is about to ring.
    const state = run(d, 0, 20, () => sit({ "zone.boom.dev_db": -6, "zone.warmth.dev_db": -5, "feedback.risk": 0.4, "feedback.freq_hz": 800 }, { "feedback.building": true }), {});
    expect(state.cards.some((c) => c.problemId === "thin-overall")).toBe(false);
    expect(state.cards.every((c) => c.advice.fix.action !== "boost" && c.advice.fix.action !== "up")).toBe(true);
  });

  it("offers the keys cut and not the vocal boost when keys cover the voice", () => {
    const d = createDecider();
    const state = run(d, 0, 15, () => sit({ "band.vocal_cover_db": 6 }, {}, { moment: "worship", instruments: { keys: true, singing: true } }));
    expect(state.cards.map((c) => c.problemId)).toEqual(["keys-covering-vocals"]);
  });

  it("calls the lead vocal buried once the level reader holds the singer past its line for eight seconds", () => {
    const buried = () => sit({ "band.voice_buried_db": 2 }, {}, { moment: "worship", instruments: { singing: true } });
    expect(run(createDecider(), 0, 6, buried).cards).toEqual([]);
    // In a room that is not too loud the singer comes up; in one that is, the band comes down first.
    const quiet = run(createDecider(), 0, 15, buried);
    expect(quiet.cards[0]?.problemId).toBe("lead-vocal-buried");
    expect(quiet.cards[0]?.advice.fix.action).toBe("up");
    const loud = run(createDecider(), 0, 15, () => sit({ "band.voice_buried_db": 2, "level.over_moment_db": 2 }, {}, { moment: "worship", instruments: { singing: true } }));
    expect(loud.cards.find((c) => c.problemId === "lead-vocal-buried")?.advice.fix.action).toBe("down");
  });

  it("says nothing while the singer reads above the buried line", () => {
    const state = run(createDecider(), 0, 20, () => sit({ "band.voice_buried_db": -1 }, {}, { moment: "worship", instruments: { singing: true } }));
    expect(state.cards.some((c) => c.problemId === "lead-vocal-buried")).toBe(false);
  });

  it("drops a fix another problem forbids instead of offering it", () => {
    const d = createDecider();
    // The system is distorting (never turn the main up) while the room is also too quiet (whose only fix is to turn the main up).
    const state = run(d, 0, 15, () => sit({}, { "level.clipping": true, "level.too_quiet_for_moment": true }, { moment: "praise" }));
    expect(state.cards.map((c) => c.problemId)).toEqual(["clipping-distortion"]);
  });

  it("holds the first card in place against a slightly bigger one", () => {
    const d = createDecider();
    run(d, 0, 12, () => sit({ "zone.boom.dev_db": 8 }));
    const before = d.state().cards[0]?.problemId;
    const state = run(d, 12, 12, () => sit({ "zone.boom.dev_db": 8, "zone.boxy": null, "zone.body.dev_db": 5 }));
    expect(state.cards[0]?.problemId).toBe(before);
  });

  it("stays quiet about a problem the volunteer skipped", () => {
    const d = createDecider();
    run(d, 0, 12, () => heavySub());
    d.skip("low-end-too-heavy", 12);
    expect(run(d, 12, 60, () => heavySub()).cards).toEqual([]);
  });
});

describe("before and after", () => {
  function started(metric: (t: number) => number) {
    const d = createDecider();
    run(d, 0, 12, () => heavySub(8));
    d.didIt(12);
    // Listening window for low-end-too-heavy is 15 s.
    const state = run(d, 12, 20, (t) => sit({ "zone.boom.dev_db": metric(t) }));
    return { d, state };
  }

  it("says checking right after I did it, and holds other advice meanwhile", () => {
    const d = createDecider();
    run(d, 0, 12, () => sit({ "zone.boom.dev_db": 8, "zone.body.dev_db": 6 }));
    const s = d.didIt(12);
    expect(s.status).toBe("checking");
    expect(s.cards).toHaveLength(1);
    expect(s.cards[0]?.state).toBe("checking");
  });

  it("calls it Helped when the measure moves the right way, and records before and after", () => {
    const { state } = started((t) => (t < 12 ? 8 : 4));
    const card = state.cards[0]!;
    expect(card.state).toBe("helped");
    expect(card.before).toBeCloseTo(8, 0);
    expect(card.after).toBeCloseTo(4, 0);
  });

  it("calls it No change when nothing moved, and tries a different fix next time", () => {
    const { d, state } = started(() => 8);
    expect(state.cards[0]?.state).toBe("no-change");
    const next = run(d, 45, 20, () => heavySub(8));
    const card = next.cards.find((c) => c.state === "todo");
    // The low end's fixes go subs, then the bass guitar's fader, then the kick, then low cuts. This desk
    // has no bass guitar channel, so after the subs comes the kit.
    expect(card?.advice.fix.control).toBe("channel.fader");
    expect(card?.advice.fix.channel_of).toBe("kit");
  });

  it("calls it Worse when it moved the wrong way and offers the move back", () => {
    const { d, state } = started((t) => (t < 12 ? 8 : 11));
    const card = state.cards[0]!;
    expect(card.state).toBe("worse");
    expect(card.undo?.fix.action).toBe("up");
    expect(card.undo?.instruction).toMatch(/up|Lift/i);
    const after = d.undone(40);
    expect(after.cards.find((c) => c.problemId === "low-end-too-heavy")?.state).toBe("undone");
  });

  it("does not say Helped when it could not measure", () => {
    const d = createDecider();
    run(d, 0, 12, () => heavySub(8));
    d.didIt(12);
    const state = run(d, 12, 20, () => sit({ "zone.boom.dev_db": null }));
    expect(state.cards[0]?.state).toBe("no-change");
  });
});

describe("the before reading", () => {
  // Volunteers make the change first and tap "I did it" afterwards, so a reading taken at the tap
  // already contains the change and the fix looks like it did nothing.
  it("is taken from while the card was up, not from just before the tap", () => {
    const d = createDecider();
    // Too heavy at 10 from the start; the volunteer turns the sub down at 25 (still above the line, so the card stays) and taps at 30.
    run(d, 0, 30, (t) => heavySub(t < 25 ? 10 : 7));
    expect(d.state().cards[0]?.problemId).toBe("low-end-too-heavy");
    d.didIt(30);
    const state = run(d, 30, 20, () => heavySub(7));
    const card = state.cards[0]!;
    expect(card.before).toBeCloseTo(10, 0);
    expect(card.state).toBe("helped");
  });

  it("uses the five seconds before the card reached the front when it was up for under ten seconds", () => {
    const d = createDecider();
    // The card reaches the front at 8. The volunteer changes the sub at 12 (still above the line) and taps at 16.
    run(d, 0, 16, (t) => heavySub(t < 12 ? 10 : 7));
    expect(d.state().cards[0]?.problemId).toBe("low-end-too-heavy");
    d.didIt(16);
    expect(d.state().cards[0]?.before).toBeCloseTo(10, 0);
  });
});

describe("results the music can fool", () => {
  const steady = (t: number, level = -20, moment: Situation["moment"] = "speaking") => sit({ "zone.boom.dev_db": t < 12 ? 8 : 4, "level.dbfs": level }, {}, { moment });

  function checked(make: (t: number) => Situation) {
    const d = createDecider();
    run(d, 0, 12, (t) => steady(t));
    d.didIt(12);
    return { d, state: run(d, 12, 20, make) };
  }

  it("still says Helped when only the fix's own measure moved", () => {
    expect(checked((t) => steady(t)).state.cards[0]?.state).toBe("helped");
  });

  it("says Couldn't tell when the moment changes during the check", () => {
    const { state } = checked((t) => steady(t, -20, t < 18 ? "speaking" : "worship"));
    expect(state.cards[0]?.state).toBe("unclear");
    expect(state.log.at(-1)?.result).toBe("unclear");
  });

  it("says Couldn't tell when the whole level moves by more than 4 dB", () => {
    const { state } = checked((t) => steady(t, t < 18 ? -20 : -14));
    expect(state.cards[0]?.state).toBe("unclear");
  });

  it("ignores a level move of 4 dB or less", () => {
    expect(checked((t) => steady(t, t < 18 ? -20 : -17)).state.cards[0]?.state).toBe("helped");
  });

  it("does not count a Couldn't tell as tried, so the same fix is offered again", () => {
    const { d } = checked((t) => sit({ "zone.boom.dev_db": 8, "level.dbfs": t < 18 ? -20 : -10 }));
    const again = run(d, 44, 30, () => sit({ "zone.boom.dev_db": 8, "level.dbfs": -10 }));
    expect(again.cards.find((c) => c.state === "todo")?.advice.fix.control).toBe("sub.level");
  });
});

describe("cool-down", () => {
  it("waits out the settle after a big move before giving the next advice", () => {
    const d = createDecider({ resultShownSeconds: 5 });
    const both = (boom: number) => sit({ "zone.boom.dev_db": boom, "zone.body.dev_db": 6 });
    run(d, 0, 12, () => both(6));
    d.didIt(12);
    // The check and the settle are 8 seconds for this move; the body problem is still there but has to wait.
    const during = run(d, 12, 8, () => both(2));
    expect(during.cards.every((c) => c.state === "checking" || c.state === "helped")).toBe(true);
    const later = run(d, 20, 30, () => both(2));
    expect(later.cards.some((c) => c.state === "todo")).toBe(true);
  });

  it("still lets feedback through in the cool-down, and nothing else", () => {
    const d = createDecider({ resultShownSeconds: 5 });
    const ring = { "feedback.risk": 1, "feedback.freq_hz": 2500 };
    const both = (boom: number) => sit({ "zone.boom.dev_db": boom, "zone.body.dev_db": 6, ...ring }, { "feedback.ringing": true });
    run(d, 0, 12, () => heavySub(8));
    d.didIt(12);
    // The check ends at 20; the ring appears at 30, after which only feedback is offered if another change were pending.
    run(d, 12, 18, () => sit({ "zone.boom.dev_db": 4, "zone.body.dev_db": 6 }));
    const state = run(d, 30, 2, () => both(2));
    expect(state.cards.filter((c) => c.state === "todo").map((c) => c.problemId)).toEqual(["feedback-active"]);
  });
});

describe("feedback while a fix is being checked", () => {
  const ring = { "feedback.risk": 1, "feedback.freq_hz": 2500 };

  it("is offered at the front straight away", () => {
    const d = createDecider();
    run(d, 0, 12, () => heavySub(8));
    d.didIt(12);
    const state = run(d, 12, 3, () => sit({ "zone.boom.dev_db": 8, ...ring }, { "feedback.ringing": true }));
    const todo = state.cards.filter((c) => c.state === "todo");
    expect(todo.map((c) => c.problemId)).toEqual(["feedback-active"]);
    expect(state.status).toBe("advice");
    expect(state.headline).toBe(todo[0]?.title);
  });

  it("does not offer other advice during the check", () => {
    const d = createDecider();
    run(d, 0, 12, () => sit({ "zone.boom.dev_db": 8, "zone.body.dev_db": 6 }));
    d.didIt(12);
    const state = run(d, 12, 5, () => sit({ "zone.boom.dev_db": 8, "zone.body.dev_db": 6 }));
    expect(state.cards.filter((c) => c.state === "todo")).toEqual([]);
  });

  it("can be acted on, which ends the earlier check as Couldn't tell and not tried", () => {
    const d = createDecider();
    run(d, 0, 12, () => heavySub(8));
    d.didIt(12);
    run(d, 12, 3, () => sit({ "zone.boom.dev_db": 8, ...ring }, { "feedback.ringing": true }));
    const s = d.didIt(15);
    expect(s.cards[0]?.problemId).toBe("feedback-active");
    expect(s.cards[0]?.state).toBe("checking");
    expect(s.cards.find((c) => c.problemId === "low-end-too-heavy")?.state).toBe("unclear");
    // Not tried: after the ring is dealt with, the same sub fix is offered again.
    const later = run(d, 15, 60, () => heavySub(8));
    expect(later.cards.find((c) => c.state === "todo")?.advice.fix.control).toBe("sub.level");
  });
});

describe("while the phone is clipping", () => {
  // The listen guard drops its confidence to 0.3 for clipping, which used to switch all advice off.
  const clip = { confidence: 0.3, guardIssues: ["clipping"] as const };

  it("still advises a ringing mic", () => {
    const d = createDecider();
    const state = run(d, 0, 6, () => sit({ "feedback.risk": 1, "feedback.freq_hz": 2500 }, { "feedback.ringing": true, "level.clipping": true }), clip);
    expect(state.cards[0]?.problemId).toBe("feedback-active");
  });

  it("still advises when the room is too loud", () => {
    const d = createDecider();
    const state = run(d, 0, 20, () => sit({}, { "level.clipping": true, "level.too_loud_for_moment": true }, { moment: "worship" }), clip);
    expect(state.cards.map((c) => c.problemId)).toContain("too-loud-for-moment");
    expect(state.status).toBe("advice");
  });

  it("keeps balance and tone advice off", () => {
    const d = createDecider();
    const state = run(d, 0, 20, () => sit({ "zone.boom.dev_db": 10 }, { "level.clipping": true }), clip);
    // Only the distortion advice itself comes through; the heavy sub reading is not trusted.
    expect(state.cards.map((c) => c.problemId)).not.toContain("low-end-too-heavy");
  });

  it("stays off for everything when something else is wrong with the listening too", () => {
    const d = createDecider();
    const state = run(d, 0, 20, () => sit({}, { "level.clipping": true, "level.too_loud_for_moment": true }, { moment: "worship" }), { confidence: 0.2, guardIssues: ["clipping", "covered"] });
    expect(state.cards).toEqual([]);
    expect(state.status).toBe("unsure");
  });
});

describe("fixes that did not help", () => {
  /** Two fixes for a heavy sub, both tried and neither moved the reading. Returns the time after the second check. */
  /** Every fix in the low end's list is tried in turn and none helps. Returns the time after the last check. */
  function bothFail(d: Decider, moment: Situation["moment"] = "speaking"): number {
    const heavy = () => sit({ "zone.boom.dev_db": 8 }, {}, { moment });
    let t = 0;
    let state = run(d, t, 12, heavy);
    t += 12;
    for (let i = 0; i < 12 && state.cards.some((c) => c.state === "todo"); i++) {
      d.didIt(t);
      run(d, t, 20, heavy);
      t += 20;
      state = run(d, t, 15, heavy);
      t += 15;
    }
    return t;
  }

  it("are not offered again straight away, and nothing is left to offer", () => {
    const d = createDecider();
    const t = bothFail(d);
    const state = run(d, t, 120, () => heavySub(8));
    expect(state.cards.filter((c) => c.state === "todo")).toEqual([]);
  });

  it("come back after 15 minutes", () => {
    const d = createDecider();
    const t = bothFail(d);
    expect(run(d, t, 600, () => heavySub(8)).cards.filter((c) => c.state === "todo")).toEqual([]);
    const later = run(d, t + 600, 400, () => heavySub(8));
    expect(later.cards.find((c) => c.state === "todo")?.advice.fix.control).toBe("sub.level");
  });

  it("come back when the moment changes", () => {
    const d = createDecider();
    const t = bothFail(d);
    expect(run(d, t, 30, () => heavySub(8)).cards.filter((c) => c.state === "todo")).toEqual([]);
    const worship = run(d, t + 30, 5, () => sit({ "zone.boom.dev_db": 8 }, {}, { moment: "worship" }));
    expect(worship.cards.find((c) => c.state === "todo")?.advice.fix.control).toBe("sub.level");
  });

  it("stay out when the moment is only briefly unknown", () => {
    const d = createDecider();
    const t = bothFail(d);
    run(d, t, 5, () => sit({ "zone.boom.dev_db": 8 }, {}, { moment: null }));
    const back = run(d, t + 5, 20, () => heavySub(8));
    expect(back.cards.filter((c) => c.state === "todo")).toEqual([]);
  });
});

describe("the log for the report", () => {
  it("records what was advised, done and found", () => {
    const d = createDecider();
    run(d, 0, 12, () => heavySub(8));
    d.didIt(12);
    run(d, 12, 20, (t) => sit({ "zone.boom.dev_db": t < 12 ? 8 : 4 }));
    expect(d.state().log.map((l) => l.kind)).toEqual(["advised", "done", "result"]);
    expect(d.state().log[2]?.result).toBe("helped");
  });

  it("keeps the same words on the card while it stays at the front", () => {
    const d = createDecider();
    const seen = new Set<string>();
    for (let t = 0; t < 40; t++) {
      const state = d.update({ timeSeconds: t, situation: heavySub(), context: context(), confidence: 0.9, momentConfirmed: true });
      const front = state.cards[0];
      if (front) seen.add(front.advice.instruction);
    }
    expect(seen.size).toBe(1);
  });
});

describe("what comes first", () => {
  const harsh = { "zone.clarity.dev_db": 6 };
  const sub = { "zone.boom.dev_db": 8 };

  it("puts ear safety above a tone or low-end score", () => {
    const d = createDecider();
    const state = run(d, 0, 12, () => sit({ ...harsh, ...sub }, { "ears.high": true }, { moment: "speaking" }));
    expect(state.cards[0]?.problemId).toBe("ear-exposure-high");
  });

  it("puts the system distorting above ear safety, and feedback above both", () => {
    const d = createDecider();
    const both = run(d, 0, 12, () => sit({}, { "level.clipping": true, "ears.high": true }));
    expect(both.cards[0]?.problemId).toBe("clipping-distortion");
    const d2 = createDecider();
    const ring = run(d2, 0, 12, () => sit({ "feedback.risk": 1, "feedback.freq_hz": 2500 }, { "feedback.ringing": true, "level.clipping": true, "ears.high": true }));
    expect(ring.cards[0]?.problemId).toBe("feedback-active");
  });

  it("ranks by what matters in the moment: a harsh voice outranks a heavy sub while speaking", () => {
    const state = run(createDecider(), 0, 12, () => sit({ ...harsh, ...sub }, { }, { moment: "speaking", instruments: { speech: true } }));
    const todo = state.cards.filter((c) => c.state === "todo").map((c) => c.problemId);
    expect(todo.indexOf("harsh-upper-mids")).toBeLessThan(todo.indexOf("low-end-too-heavy"));
  });

  it("scores the same problem differently in different moments", () => {
    const at = (moment: Situation["moment"]) => run(createDecider(), 0, 12, () => sit(harsh, {}, { moment, instruments: { speech: true } })).cards[0]!.score;
    expect(at("speaking")).toBeGreaterThan(at("worship"));
  });

  it("keeps the card on screen until another scores 25% higher", () => {
    const d = createDecider();
    // The sub is alone first and takes the front.
    const first = run(d, 0, 12, () => sit(sub, {}, { moment: "speaking" }));
    expect(first.cards[0]?.problemId).toBe("low-end-too-heavy");
    const subScore = first.cards[0]!.score;
    // A harsh voice arrives. It may outscore the sub, but only by less than 25%, so the sub stays.
    const next = run(d, 12, 12, () => sit({ ...sub, ...harsh }, {}, { moment: "speaking", instruments: { speech: true } }));
    const harshCard = next.cards.find((c) => c.problemId === "harsh-upper-mids")!;
    const ratio = harshCard.score / subScore;
    if (ratio < 1.25) expect(next.cards[0]?.problemId).toBe("low-end-too-heavy");
    else expect(next.cards[0]?.problemId).toBe("harsh-upper-mids");
    expect(ratio).toBeGreaterThan(0);
  });

  it("lets a higher tier take the front at once, whatever the score", () => {
    const d = createDecider();
    run(d, 0, 12, () => sit(sub, {}, { moment: "speaking" }));
    const next = run(d, 12, 12, () => sit(sub, { "ears.high": true }, { moment: "speaking" }));
    expect(next.cards[0]?.problemId).toBe("ear-exposure-high");
  });
});

describe("speed after a change", () => {
  it("checks a fader or a move of 3 dB or more in 8 seconds", () => {
    const d = createDecider();
    run(d, 0, 12, () => heavySub(8));
    d.didIt(12);
    expect(run(d, 12, 7, () => heavySub(4)).cards[0]?.state).toBe("checking");
    expect(run(d, 19, 2, () => heavySub(4)).cards[0]?.state).toBe("helped");
  });

  it("checks a small move in 6 seconds", () => {
    const d = createDecider();
    const unclear = (gap: number) => sit({ "speech.clarity_gap_db": gap }, {}, { moment: "speaking", instruments: { speech: true } });
    run(d, 0, 14, () => unclear(6));
    const card = d.state().cards[0]!;
    expect(card.problemId).toBe("pastor-speech-unclear");
    expect(card.advice.fix.amount_db ?? 0).toBeLessThan(3);
    d.didIt(14);
    expect(run(d, 14, 5, () => unclear(2)).cards[0]?.state).toBe("checking");
    expect(run(d, 19, 2, () => unclear(2)).cards[0]?.state).toBe("helped");
  });

  it("offers the next fix 8 seconds after a big move, not 20", () => {
    const d = createDecider({ resultShownSeconds: 2 });
    const both = (boom: number) => sit({ "zone.boom.dev_db": boom, "zone.body.dev_db": 6 });
    run(d, 0, 12, () => both(6));
    d.didIt(12);
    const later = run(d, 12, 12, () => both(2));
    expect(later.cards.some((c) => c.state === "todo")).toBe(true);
  });

  it("never holds feedback back for a check or a settle, in the first second after I did it", () => {
    const d = createDecider();
    run(d, 0, 12, () => heavySub(8));
    d.didIt(12);
    const ring = { "feedback.risk": 1, "feedback.freq_hz": 2500 };
    const state = run(d, 12, 1, () => sit({ "zone.boom.dev_db": 8, ...ring }, { "feedback.ringing": true }));
    expect(state.cards.find((c) => c.state === "todo")?.problemId).toBe("feedback-active");
  });
});

describe("how long a check waits", () => {
  it("is never shorter than the metric takes to settle plus a second, and never over the cap", () => {
    for (const p of PROBLEMS) {
      for (const settle of [6, 8]) {
        const window = checkWindow(settle, p.verify.metric);
        expect(window, `${p.id} (${p.verify.metric}) after a ${settle} s settle`).toBeGreaterThanOrEqual(Math.min(MAX_CHECK_WINDOW_SECONDS, (METRICS[p.verify.metric]?.integrationSeconds ?? 0) + 1));
        expect(window).toBeGreaterThanOrEqual(settle);
        expect(window).toBeLessThanOrEqual(MAX_CHECK_WINDOW_SECONDS);
      }
    }
  });

  it("keeps the settle time for fast metrics and stretches for the twenty-second ones", () => {
    expect(checkWindow(6, "level.dbfs")).toBe(6);
    expect(checkWindow(8, "zone.boom.dev_db")).toBe(8);
    expect(checkWindow(6, "level.swing_db")).toBe(18);
    expect(checkWindow(8, "level.peak_jump_db")).toBe(21);
    expect(checkWindow(6, "lowend.thump_count")).toBe(28);
  });

  it("holds the verdict on a swing check until the window has run, and reads only the last seconds of it", () => {
    const d = createDecider();
    const swinging = (swing: number) => sit({ "level.swing_db": swing }, {}, { moment: "speaking", instruments: { speech: true } });
    run(d, 0, 14, () => swinging(14));
    const card = d.state().cards[0]!;
    expect(PROBLEMS.find((p) => p.id === card.problemId)?.verify.metric).toBe("level.swing_db");
    d.didIt(14);
    // Calmer at once, but a 20 second meter would still be mid-move: it must not be judged at the 6 second mark.
    expect(run(d, 14, 8, () => swinging(2)).cards[0]?.state).toBe("checking");
    expect(d.state().cards[0]?.windowSeconds).toBe(18);
    expect(run(d, 22, 12, () => swinging(2)).cards[0]?.state).toBe("helped");
  });
});

describe("combinations that keep advice from contradicting itself", () => {
  const quiet = { "level.too_quiet_for_moment": true };

  it("brings the low end into line before raising everything", () => {
    const d = createDecider();
    // Too quiet and boomy together: raising the main would lift the boom, so only the boom is raised.
    const state = run(d, 0, 14, () => sit({ "zone.boom.dev_db": 8 }, quiet));
    expect(state.cards[0]?.problemId).toBe("low-end-too-heavy");
    expect(state.cards.some((c) => c.problemId === "too-quiet-for-moment")).toBe(false);
    // Once the low end is fine, the quiet room is raised.
    const later = run(d, 14, 14, () => sit({ "zone.boom.dev_db": 2 }, quiet));
    expect(later.cards.some((c) => c.problemId === "too-quiet-for-moment")).toBe(true);
  });

  it("for half a minute after a ring clears, does not raise the main or the channel that rang", () => {
    const quietProblem = PROBLEMS.find((p) => p.id === "too-quiet-for-moment") as Problem;
    const raiseRang: Problem = { ...(JSON.parse(JSON.stringify(quietProblem)) as Problem), id: "raise-the-mic", fixes: { "whole-room-quiet": [{ control: "channel.fader", channel_of: "likely_mic", action: "up", amount_db: 2 }] } };
    const raiseKeys: Problem = { ...(JSON.parse(JSON.stringify(quietProblem)) as Problem), id: "raise-the-keys", fixes: { "whole-room-quiet": [{ control: "channel.fader", channel_of: "keys", action: "up", amount_db: 2 }] } };
    const ids = (cards: Array<{ problemId: string }>) => cards.map((c) => c.problemId);
    const ring = () => sit({ "feedback.risk": 1, "feedback.freq_hz": 2500 }, { "feedback.ringing": true });

    // The same fake clock for each: ring for 10 s, clear, then the room is quiet for the next 50 s.
    const play = (problems: Problem[]) => {
      const d = createDecider({ problems: [PROBLEMS.find((p) => p.id === "feedback-active") as Problem, ...problems], mutedSeconds: 1 });
      const seen: Array<{ t: number; ids: string[] }> = [];
      run(d, 0, 10, ring);
      for (let t = 10; t < 60; t++) seen.push({ t, ids: ids(d.update({ timeSeconds: t, situation: sit({}, quiet), context: context(), confidence: 0.9, momentConfirmed: true }).cards) });
      return seen;
    };

    for (const problem of [quietProblem, raiseRang]) {
      const seen = play([problem]);
      const first = seen.find((s) => s.ids.includes(problem.id));
      // The last ringing second was 9, so nothing is raised before 39; it is offered soon after, so the rule does not hold it back for good.
      expect(first, problem.id).toBeDefined();
      expect(first?.t, problem.id).toBeGreaterThanOrEqual(39);
      expect(first?.t, problem.id).toBeLessThan(45);
    }
    // Another channel is not the one that rang, so turning it up is fine at once.
    const keys = play([raiseKeys]).find((s) => s.ids.includes("raise-the-keys"));
    expect(keys?.t).toBeLessThan(25);
  });
});

describe("while nothing is playing", () => {
  const idle = { programPresent: false };
  const ring = (over: Partial<Situation> = {}) => sit({ "feedback.risk": 1, "feedback.freq_hz": 2500 }, { "feedback.ringing": true }, over);

  it("gives no card for anything but a ring, however long the problem lasts", () => {
    const state = run(createDecider(), 0, 60, () => sit({ "zone.boom.dev_db": 14, "lowend.thump_count": 9, "zone.body.dev_db": 6 }, { "level.too_loud_for_moment": true }, idle));
    expect(state.cards).toEqual([]);
    expect(state.noKnob).toEqual([]);
  });

  it("still gives the feedback card at once, in an empty room, with nobody on the mic", () => {
    const d = createDecider();
    // Nothing is heard: no instrument is present and the context holds back every input.
    const ctx = { ...context(), heard: [] as string[], voiceHeard: false };
    let state = d.state();
    for (let t = 0; t < 4; t++) state = d.update({ timeSeconds: t, situation: ring(idle), context: ctx, confidence: 0.9, momentConfirmed: true });
    expect(state.cards[0]?.problemId).toBe("feedback-active");
    // The open mic is named although it is not heard, because the ring is the proof that it is open.
    expect(state.cards[0]?.advice.channel?.n).toBeDefined();
  });

  it("starts every persistence timer again when the gate closes", () => {
    const d = createDecider();
    // Seven seconds of a heavy sub with the music playing: one second short of the 8 it must last.
    run(d, 0, 7, () => heavySub());
    // The gate closes for a second, then opens with the same sound. The seven seconds do not count.
    run(d, 7, 1, () => sit({ "zone.boom.dev_db": 8 }, {}, idle));
    expect(run(d, 8, 4, () => heavySub()).cards).toEqual([]);
    expect(run(d, 12, 12, () => heavySub()).cards[0]?.problemId).toBe("low-end-too-heavy");
  });

  it("calls a check Couldn't tell, and does not count the fix as tried, when the room goes quiet during it", () => {
    const d = createDecider();
    run(d, 0, 12, () => heavySub());
    d.didIt(12);
    const state = run(d, 12, 12, () => sit({ "zone.boom.dev_db": 2 }, {}, idle));
    expect(state.cards.find((c) => c.problemId === "low-end-too-heavy")?.state).toBe("unclear");
    // Played again, the same fix is offered, not skipped as one that failed.
    expect(run(d, 24, 20, () => heavySub()).cards.find((c) => c.state === "todo")?.problemId).toBe("low-end-too-heavy");
  });
});

describe("naming a channel", () => {
  const channels: ChannelInfo[] = [
    { n: 1, role: "main-voice", name: "Lead vocal" },
    { n: 3, role: "keys", name: "Keyboard" },
    { n: 4, role: "kit", name: "Drum kit" },
  ];
  const base = { profile: getProfile("behringer-xr18")!, channels, gear: { geq: true, subAux: true, comp: false }, moment: "worship" as const };

  it("gives a keyboard fix only while the keyboard is heard, and the next fix when it is not", () => {
    // Keys covering the voice: its first fix is on the keyboard channel.
    const situation = () => sit({ "band.vocal_cover_db": 6 }, {}, { moment: "worship", instruments: { keys: true, singing: true } });
    const heard = createDecider();
    let state = heard.state();
    for (let t = 0; t < 15; t++) state = heard.update({ timeSeconds: t, situation: situation(), context: { ...base, heard: ["keys", "main-voice"], voiceHeard: true }, confidence: 0.9, momentConfirmed: true });
    expect(state.cards[0]?.advice.channel?.role).toBe("keys");
    const silent = createDecider();
    state = silent.state();
    for (let t = 0; t < 15; t++) state = silent.update({ timeSeconds: t, situation: situation(), context: { ...base, heard: ["main-voice"], voiceHeard: true }, confidence: 0.9, momentConfirmed: true });
    expect(state.cards.every((c) => c.advice.channel?.role !== "keys")).toBe(true);
  });
});

describe("measuring the move", () => {
  // Too loud for speaking, with the room's own level: before the move, and after it.
  const loud = (dbfs: number, stage = false) => sit({ "level.over_moment_db": 4, "level.dbfs": dbfs }, { "level.too_loud_for_moment": true, ...(stage ? { "level.stage_dominant": true } : {}) });

  function moveMain(fallDb: number): { d: Decider; card: ReturnType<Decider["state"]>["cards"][number] | undefined } {
    const d = createDecider();
    const offered = run(d, 0, 12, () => loud(-20));
    expect(offered.cards[0]?.problemId).toBe("too-loud-for-moment");
    expect(offered.cards[0]?.advice.fix.control).toBe("main.fader");
    d.didIt(12);
    // The result stays up for 30 s after the check, so it is read while still shown.
    const after = run(d, 12, 15, () => loud(-20 - fallDb));
    return { d, card: after.cards.find((c) => c.problemId === "too-loud-for-moment" && c.state !== "todo") };
  }

  it("says the stage is the problem when 3 dB off the main moves the room by half a dB", () => {
    const { d, card } = moveMain(0.5);
    expect(card?.move?.verdict).toBe("stage");
    expect(card?.move?.paShare).toBeLessThan(0.4);
    expect(d.move()?.verdict).toBe("stage");
  });

  it("says the PA was the problem when the room falls the full 3 dB", () => {
    const { d, card } = moveMain(3);
    expect(card?.move?.verdict).toBe("pa");
    expect(d.move()?.verdict).toBe("pa");
  });

  it("turns to the stage, not the main again, once the move showed the stage is loud", () => {
    const d = createDecider();
    const state = run(d, 0, 12, () => loud(-20, true));
    expect(state.cards[0]?.problemId).toBe("too-loud-for-moment");
    expect(state.cards[0]?.advice.causeId).toBe("stage-loud");
    expect(state.cards[0]?.advice.fix.control).not.toBe("main.fader");
  });
});

describe("a part the level reader puts its finger on", () => {
  const channels = [{ n: 1, role: "main-voice", name: "Main voice" }, { n: 2, role: "keys", name: "Keys" }, { n: 3, role: "kit", name: "Drums" }];
  const ask = (situation: () => ReturnType<typeof sit>, levelParts: Record<string, string>) => {
    const d = createDecider();
    let state = d.state();
    for (let t = 0; t < 15; t++) state = d.update({ timeSeconds: t, situation: situation(), context: { ...context("behringer-xr18"), channels, levelParts }, confidence: 0.9, momentConfirmed: true });
    return state;
  };

  it("says to take that part down, not the loudest one the recogniser scores", () => {
    const over = () => sit({ "band.part_over_db": 2 }, {}, { moment: "worship", instruments: { singing: true } });
    const card = ask(over, { loud_part: "kit" }).cards[0];
    expect(card?.problemId).toBe("part-over-singer");
    expect(card?.advice.channel?.name).toBe("Drums");
    expect(card?.advice.fix.action).toBe("down");
  });

  it("cuts the muddy range on the part that carries it", () => {
    const muddy = () => sit({ "zone.warmth.dev_db": 6, "tone.part_warmth": 0.2 }, {}, { moment: "worship", instruments: { keys: true } });
    const card = ask(muddy, { warmth_part: "keys" }).cards[0];
    expect(card?.problemId).toBe("lowmid-buildup");
    expect(card?.advice.channel?.name).toBe("Keys");
  });

  it("falls back to the earlier advice when no part carries it", () => {
    const muddy = () => sit({ "zone.warmth.dev_db": 6, "tone.part_warmth": -0.2 }, {}, { moment: "worship", instruments: { keys: true } });
    expect(ask(muddy, {}).cards[0]?.advice.causeId).not.toBe("one-part-muddy");
  });
});
