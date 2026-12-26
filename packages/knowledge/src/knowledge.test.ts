import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PROFILES, getProfile } from "@eti/mixers";
import { readBankSource, serialiseBank } from "../scripts/bank-source";
import { COMBINATIONS, FAMILIES, FLAGS, MAX_CHECK_WINDOW_SECONDS, METRICS, PROBLEMS, RAISING_ACTIONS, buildAdvice, checkFix, evaluate, getProblem, matchProblem, pickCause, severityOf, validateCombination, validateProblem, type ChannelInfo, type MixContext, type Problem, type Situation } from "./index";

const CHANNELS: ChannelInfo[] = [
  { n: 1, role: "main-voice", name: "Main voice" },
  { n: 2, role: "backing", name: "Backing voice 1" },
  { n: 3, role: "keys", name: "Keyboard" },
  { n: 4, role: "snare", name: "Snare" },
  { n: 5, role: "bass", name: "Bass guitar" },
  { n: 6, role: "electric-guitar", name: "Electric guitar" },
  { n: 7, role: "talking", name: "Talking drum" },
  { n: 8, role: "organ", name: "Organ" },
  { n: 9, role: "choir", name: "Choir 1" },
];

function ctxFor(profileId: string, over: Partial<MixContext> = {}): MixContext {
  const profile = getProfile(profileId);
  if (!profile) throw new Error(profileId);
  return { profile, channels: CHANNELS, gear: { geq: true, subAux: true, comp: true }, moment: "speaking", ...over };
}

const empty: Situation = { metrics: {}, flags: {}, moment: null, instruments: {} };

describe("the problem bank", () => {
  const source = readBankSource();

  it("has no errors in any source file", () => {
    expect(source.errors).toEqual([]);
  });
  it("is compiled and up to date", () => {
    const committed = readFileSync(new URL("./bank.generated.json", import.meta.url), "utf8");
    expect(committed, "run `npm run build:bank -w @eti/knowledge`").toBe(serialiseBank(source));
  });
  it("holds the whole version 1 catalogue: at least 50 entries over all nine families", () => {
    expect(PROBLEMS.length).toBeGreaterThanOrEqual(50);
    for (const f of FAMILIES) expect(PROBLEMS.some((p) => p.family === f), f).toBe(true);
  });
  it("marks every entry as a draft for Daniel to review", () => {
    expect(PROBLEMS.filter((p) => p.status !== "draft-needs-daniel-review").map((p) => p.id)).toEqual([]);
  });
  it("names every entry in the catalogue of docs/problem-bank.md", () => {
    const wanted = [
      "feedback-active", "feedback-building", "monitor-feedback", "room-ringing-after-notes",
      "low-end-too-heavy", "low-end-too-light", "boomy-room-mode", "kick-buried", "low-end-rumble", "wind-or-pop-on-mic",
      "lowmid-buildup", "boxy-mids", "harsh-upper-mids", "too-bright-hissy", "dull-lacking-air", "thin-overall", "nasal-vocal",
      "lead-vocal-buried", "lead-vocal-too-loud", "backing-overpowering-lead", "choir-unclear", "pastor-speech-unclear", "pastor-level-swings", "sibilance", "plosives", "voice-distorting",
      "instrument-dominating", "keys-covering-vocals", "drums-dominating", "talking-drum-too-loud", "talking-drum-too-soft", "guitar-or-violin-lost", "organ-swamping",
      "speech-level-swinging", "instrument-peaks-jumping", "over-compression-pumping",
      "too-loud-for-moment", "too-quiet-for-moment", "ear-exposure-high", "clipping-distortion",
      "too-much-echo-for-speech", "hum-or-buzz", "hiss", "open-mics-adding-noise", "crowd-noise-covering-speech",
      "one-main-speaker-not-working", "speakers-out-of-balance", "sub-not-working",
    ];
    expect(wanted.filter((id) => getProblem(id) === undefined)).toEqual([]);
  });
  it("says why when something cannot be measured, and measures the rest", () => {
    const unmeasured = PROBLEMS.filter((p) => !p.measurable);
    expect(unmeasured.length).toBeGreaterThan(0);
    expect(unmeasured.every((p) => (p.unmeasured_reason ?? "").length > 20)).toBe(true);
    expect(PROBLEMS.filter((p) => p.measurable).length).toBeGreaterThanOrEqual(35);
  });
  it("never lets a feedback fix raise anything", () => {
    for (const p of PROBLEMS.filter((p) => p.family === "feedback"))
      for (const fixes of Object.values(p.fixes)) for (const f of fixes) expect(RAISING_ACTIONS).not.toContain(f.action);
  });
  it("only names metrics and flags that exist", () => {
    for (const m of ["zone.boom.dev_db", "feedback.risk"]) expect(METRICS[m]).toBeDefined();
    expect(FLAGS["feedback.ringing"]).toBeDefined();
  });
  it("has combination rules that all name real problems", () => {
    expect(COMBINATIONS.length).toBeGreaterThanOrEqual(5);
    expect(COMBINATIONS.map((c) => c.kind).sort()).toEqual(expect.arrayContaining(["suppress", "merge_cause", "no_raise_while"]));
  });
});

describe("the validator", () => {
  const good = (): Problem => structuredClone(getProblem("low-end-too-heavy") as Problem);
  it("accepts a bank entry", () => expect(validateProblem(good())).toEqual([]));
  it("catches an unknown metric, a missing fallback cause and a raising feedback fix", () => {
    const a = good();
    (a.detect.all[0] as { metric: string }).metric = "zone.boomm.dev_db";
    expect(validateProblem(a).join("\n")).toMatch(/unknown metric/);
    const b = good();
    (b.causes[b.causes.length - 1] as { when?: unknown }).when = { flag: "gear.geq" };
    expect(validateProblem(b).join("\n")).toMatch(/fallback/);
    const c = structuredClone(getProblem("feedback-active") as Problem);
    (c.fixes["open-mic-near-speaker"] as unknown[]).push({ control: "channel.fader", channel_of: "main-voice", action: "up", amount_db: 2 });
    expect(validateProblem(c).join("\n")).toMatch(/must not raise/);
  });
  it("refuses a verify metric that nothing can drive, or one too slow to wait for, and a leftover window_s", () => {
    const a = good();
    a.verify.metric = "lowend.rumble_db";
    expect(validateProblem(a).join("\n")).toMatch(/no measured integrationSeconds/);
    const b = good();
    (b.verify as unknown as { window_s: number }).window_s = 15;
    expect(validateProblem(b).join("\n")).toMatch(/window_s is gone/);
  });
  it("gives every problem a verify metric with a measured settling time that fits the longest check", () => {
    for (const p of PROBLEMS) {
      const seconds = METRICS[p.verify.metric]?.integrationSeconds;
      expect(seconds, `${p.id} verifies with ${p.verify.metric}`).not.toBeNull();
      expect(seconds as number, p.id).toBeLessThan(MAX_CHECK_WINDOW_SECONDS);
    }
  });
  it("catches a control that cannot do the action, a missing amount and an oversize amount", () => {
    const a = good();
    (a.fixes["sub-level"] as unknown[])[0] = { control: "channel.mute", channel_of: "main-voice", action: "down" };
    expect(validateProblem(a).join("\n")).toMatch(/cannot "down"/);
    const b = good();
    (b.fixes["sub-level"] as unknown[])[0] = { control: "sub.level", action: "down" };
    expect(validateProblem(b).join("\n")).toMatch(/amount_db/);
    const c = good();
    (c.fixes["sub-level"] as unknown[])[0] = { control: "sub.level", action: "down", amount_db: 30 };
    expect(validateProblem(c).join("\n")).toMatch(/amount_db/);
  });
  it("catches a problem that cannot be measured with no reason", () => {
    const p = good();
    p.measurable = false;
    expect(validateProblem(p).join("\n")).toMatch(/unmeasured_reason/);
  });
});

describe("evaluating what was measured", () => {
  const sub = getProblem("low-end-too-heavy") as Problem;
  const s = (metrics: Situation["metrics"], extra: Partial<Situation> = {}): Situation => ({ ...empty, metrics, ...extra });

  it("fires on a measured excess and waits out the persistence time", () => {
    const m = matchProblem(sub, s({ "zone.boom.dev_db": 8 }));
    expect(m.holds).toBe(true);
    expect(m.persistsSeconds).toBe(8);
    expect(matchProblem(sub, s({ "zone.boom.dev_db": 2 })).holds).toBe(false);
    // Between the tone tolerance and the measured bar, the call is not yet sure enough to make.
    expect(matchProblem(sub, s({ "zone.boom.dev_db": 5 })).holds).toBe(false);
  });
  it("never fires on a value that was not measured", () => {
    expect(matchProblem(sub, s({})).holds).toBe(false);
    expect(matchProblem(sub, s({ "zone.boom.dev_db": null })).holds).toBe(false);
  });
  it("treats not knowing an instrument as not a match, either way", () => {
    expect(evaluate({ instrument: "talking", present: true }, s({}, { instruments: { talking: null } }))).toBe(false);
    expect(evaluate({ instrument: "talking", present: false }, s({}, { instruments: { talking: null } }))).toBe(false);
    expect(evaluate({ instrument: "kit", present: false }, s({}, { instruments: { kit: false } }))).toBe(true);
  });
  it("raises severity by the moment", () => {
    expect(severityOf(sub, s({}, { moment: "praise" }))).toBe(2);
    expect(severityOf(sub, s({}, { moment: "speaking" }))).toBe(3);
  });
  it("picks the first cause that fits and falls back to the last", () => {
    const mud = getProblem("lowmid-buildup") as Problem;
    expect(pickCause(mud, s({}, { instruments: { keys: true } }))).toBe("keys-lowmid");
    expect(pickCause(mud, s({ "room.bass_build_up_db": 6 }))).toBe("room-mode");
    expect(pickCause(mud, s({}))).toBe("too-much-low-mid");
  });
});

describe("the sentence builder", () => {
  const mud = getProblem("lowmid-buildup") as Problem;
  const fix = (mud.fixes["keys-lowmid"] as NonNullable<Problem["fixes"][string]>)[0]!;

  it("says it in plain words on a digital desk and keeps the numbers for the engineer line", () => {
    const a = buildAdvice(mud, "keys-lowmid", fix, ctxFor("behringer-xr18", { dominantRole: "keys" }));
    expect(a.instruction).toBe("Cut some low mids on the keyboard a little.");
    expect(a.where).toBe("Channel 3, Keyboard: EQ, low mid, around 300 Hz.");
    expect(a.numbers).toBe("-3 dB at 315 Hz, Q 1.4");
    expect(a.sentence.startsWith("The sound is muddy. ")).toBe(true);
    expect(a.sentence.endsWith("blurs the band.")).toBe(true);
  });
  // A harsh voice at 3 kHz is the one tone fix a small analog desk can reach: its MID knob sits at 2.5 kHz.
  const harsh = getProblem("harsh-upper-mids") as Problem;
  const harshFix = (harsh.fixes["vocal-harsh"] as NonNullable<Problem["fixes"][string]>)[0]!;
  it("gives a small turn on an analog desk, never a clock position or dB in the plain line", () => {
    const a = buildAdvice(harsh, "vocal-harsh", harshFix, ctxFor("yamaha-mg"));
    expect(a.instruction).toBe("Cut some upper mids on the main voice, a small turn down.");
    expect(a.instruction).not.toMatch(/o'clock|dB/);
    expect(a.where).toBe("Channel 1, Main voice: the MID knob.");
    expect(a.steps.join(" ")).not.toMatch(/12 o'clock/);
  });
  it("turns the other way for a boost", () => {
    const boost = { ...harshFix, action: "boost" as const };
    expect(buildAdvice(harsh, "vocal-harsh", boost, ctxFor("yamaha-mg")).instruction).toMatch(/Add some upper mids to the main voice, a small turn up/);
  });
  it("gives a clock position only in the steps, and only when the knob is known to start at 12 o'clock", () => {
    const a = buildAdvice(harsh, "vocal-harsh", harshFix, { ...ctxFor("yamaha-mg"), knobsAtCentre: true });
    expect(a.instruction).not.toMatch(/o'clock/);
    expect(a.steps.join(" ")).toMatch(/12 o'clock/);
    expect(a.steps.join(" ")).toMatch(/about \d+ o'clock/);
  });
  it("says so when a fixed EQ band is near the pitch but cannot land on it", () => {
    const a = buildAdvice(harsh, "vocal-harsh", harshFix, ctxFor("yamaha-mg"));
    expect(a.notes.join(" ")).toMatch(/will not land exactly/);
  });
  describe("reach and the voice guard", () => {
    const cut = (hz: number, role: "main-voice" | "keys" | "backing" | "choir") => ({ control: "channel.eq" as const, channel_of: role, action: "cut" as const, freq_hz: hz, amount_db: 3 });
    const odd = (bands: Array<{ shape: "bell" | "shelf-low" | "shelf-high"; frequency: { mode: "fixed"; hz: number } | { mode: "sweep"; minHz: number; maxHz: number } }>) => {
      const profile = JSON.parse(JSON.stringify(getProfile("yamaha-mg"))) as NonNullable<ReturnType<typeof getProfile>>;
      profile.strips = [{ id: "all", name: "all", channels: "any", bands: bands.map((b, i) => ({ id: `b${i}`, name: `B${i}`, gainRangeDb: [-15, 15] as [number, number], hasQ: false, ...b })) }];
      return { ...ctxFor("yamaha-mg"), profile, channels: [...CHANNELS, { n: 10, role: "backing", name: "Backing voice 2" }] };
    };
    it("says which pitch no knob reaches", () => {
      const check = checkFix(cut(500, "main-voice"), ctxFor("yamaha-mg"));
      expect(check).toEqual({ available: false, fixability: 0, reason: "No knob on this channel reaches 500 Hz" });
    });
    it("uses the reach fixability, not a fixed 0.45", () => {
      expect(checkFix(cut(3000, "main-voice"), ctxFor("yamaha-mg")).fixability).toBe(0.85);
      expect(checkFix(cut(300, "main-voice"), ctxFor("behringer-xr18")).fixability).toBe(1);
    });
    it("refuses a cut below 1 kHz on a voice when the band that would act sits in 1 to 4 kHz, whatever the profile says", () => {
      // A bell at 1.2 kHz is within half an octave of 900 Hz, so the reach rule alone allows it.
      const ctx = odd([{ shape: "bell", frequency: { mode: "fixed", hz: 1200 } }]);
      expect(checkFix(cut(900, "keys"), ctx).available).toBe(true);
      for (const role of ["main-voice", "backing", "choir"] as const) {
        const roleCtx = { ...ctx, channels: [{ n: 1, role, name: "Voice" }] };
        const check = checkFix(cut(900, role), roleCtx);
        expect(check.available, role).toBe(false);
        expect(check.reason).toMatch(/harder to understand/);
      }
    });
    it("refuses a swept band that would sit at 1 kHz or above, and a high shelf with its corner below 4 kHz", () => {
      expect(checkFix(cut(850, "main-voice"), odd([{ shape: "bell", frequency: { mode: "sweep", minHz: 1000, maxHz: 8000 } }])).available).toBe(false);
      expect(checkFix(cut(600, "main-voice"), odd([{ shape: "shelf-high", frequency: { mode: "fixed", hz: 700 } }])).available).toBe(false);
      // A high shelf at 10 kHz is nowhere near the words.
      expect(checkFix(cut(8000, "main-voice"), odd([{ shape: "shelf-high", frequency: { mode: "fixed", hz: 10000 } }])).available).toBe(true);
    });
    it("lets a cut at or above 1 kHz through, and a boost, and a swept band that sits below 1 kHz", () => {
      expect(checkFix(cut(1000, "main-voice"), odd([{ shape: "bell", frequency: { mode: "fixed", hz: 1200 } }])).available).toBe(true);
      expect(checkFix({ ...cut(900, "main-voice"), action: "boost" as const }, odd([{ shape: "bell", frequency: { mode: "fixed", hz: 1200 } }])).available).toBe(true);
      expect(checkFix(cut(500, "main-voice"), odd([{ shape: "bell", frequency: { mode: "sweep", minHz: 100, maxHz: 8000 } }])).available).toBe(true);
    });
  });

  describe("help the desk gives", () => {
    const distorting = getProblem("voice-distorting") as Problem;
    const gain = (distorting.fixes["gain-too-hot"] as NonNullable<Problem["fixes"][string]>)[0]!;
    it("on the FLOW 8 the first move for a distorting voice is to run EZ-Gain, not to turn the knob", () => {
      const a = buildAdvice(distorting, "gain-too-hot", gain, ctxFor("behringer-flow8"));
      expect(a.instruction).toBe("Run EZ-Gain on the main voice.");
      expect(a.where).toBe("Channel 1, Main voice: EZ-Gain.");
      expect(a.numbers).toBeNull();
    });
    it("on the TF the gain line says to turn until GainFinder is green", () => {
      const a = buildAdvice(distorting, "gain-too-hot", gain, ctxFor("yamaha-tf"));
      expect(a.where).toBe("Channel 1, Main voice: the Gain knob, until GainFinder is green.");
      expect(a.steps.join(" ")).toMatch(/GainFinder until it is green/);
    });
    it("a desk with no gain help keeps the plain gain line", () => {
      expect(buildAdvice(distorting, "gain-too-hot", gain, ctxFor("behringer-xr18")).where).toBe("Channel 1, Main voice: the Gain knob.");
    });
    it("the Qu 5, 6 and 7 name their Feedback Assistant on a ring, and other desks do not", () => {
      const ring = getProblem("monitor-feedback") as Problem;
      const send = (ring.fixes["monitor-send-high"] as NonNullable<Problem["fixes"][string]>)[0]!;
      const qu = buildAdvice(ring, "monitor-send-high", send, { ...ctxFor("allen-heath-qu-567"), stageMonitors: 1 });
      expect(qu.notes.join(" ")).toMatch(/Feedback Assistant/);
      const feedback = getProblem("feedback-active") as Problem;
      const fix = Object.values(feedback.fixes).flat()[0]!;
      expect(buildAdvice(feedback, Object.keys(feedback.fixes)[0]!, fix, ctxFor("allen-heath-qu-567")).notes.join(" ")).toMatch(/Feedback Assistant/);
      expect(buildAdvice(ring, "monitor-send-high", send, { ...ctxFor("allen-heath-qu"), stageMonitors: 1 }).notes.join(" ")).not.toMatch(/Feedback Assistant/);
    });
  });

  describe("monitor sends and the sub", () => {
    const send = { control: "channel.monitor_send" as const, channel_of: "main-voice" as const, action: "down" as const, amount_db: 3 };
    const monitorProblem = getProblem("monitor-feedback") as Problem;

    it("a monitor send is available on every family that has an aux or a bus, once Setup counts a stage monitor", () => {
      for (const p of PROFILES) {
        const check = checkFix(send, { ...ctxFor(p.id), stageMonitors: 1 });
        expect(check.available, p.id).toBe(true);
      }
    });
    it("a setup with no stage monitors never gets a monitor-send fix, on any family", () => {
      for (const p of PROFILES) {
        expect(checkFix(send, { ...ctxFor(p.id), stageMonitors: 0 }).available, p.id).toBe(false);
        expect(checkFix(send, ctxFor(p.id)).available, `${p.id} unset`).toBe(false);
      }
    });
    it("never counts an effects send as a monitor send", () => {
      const fxOnly = JSON.parse(JSON.stringify(getProfile("behringer-xr18"))) as NonNullable<ReturnType<typeof getProfile>>;
      fxOnly.sends = fxOnly.sends.filter((x) => x.kind === "fx");
      expect(checkFix(send, { ...ctxFor("behringer-xr18"), profile: fxOnly, stageMonitors: 2 }).available).toBe(false);
    });
    it("says where the send is, using the monitor named on the Mixer screen", () => {
      const xr = { ...ctxFor("behringer-xr18"), stageMonitors: 1, monitorFeeds: [{ monitor: "Monitor 1", send: "bus1" }] };
      expect(buildAdvice(monitorProblem, "monitor-send-high", send, xr).where).toBe("Channel 1, Main voice: the send to Bus 1 (Monitor 1).");
      const mg = { ...ctxFor("yamaha-mg"), stageMonitors: 1, monitorFeeds: [{ monitor: "Monitor 1", send: "aux1" }] };
      expect(buildAdvice(monitorProblem, "monitor-send-high", send, mg).where).toBe("Channel 1, Main voice: the AUX 1 knob (the monitor send).");
      const none = { ...ctxFor("behringer-xr18"), stageMonitors: 1 };
      expect(buildAdvice(monitorProblem, "monitor-send-high", send, none).where).toBe("Channel 1, Main voice: the send to the stage monitor.");
    });
    it("the sub's level is where the volunteer said it is fed from", () => {
      const sub = { control: "sub.level" as const, action: "down" as const, amount_db: 3 };
      const problem = getProblem("low-end-too-heavy") as Problem;
      const base = ctxFor("behringer-xr18");
      expect(buildAdvice(problem, "sub-level", sub, { ...base, subFeed: { kind: "bus", send: "bus6" } }).where).toBe("Bus 6 (Sub): the fader.");
      expect(buildAdvice(problem, "sub-level", sub, { ...base, subFeed: { kind: "own-knob" } }).where).toBe("The level knob on the sub itself.");
      expect(buildAdvice(problem, "sub-level", sub, { ...base, subFeed: { kind: "main" } }).where).toBe("Your sub has no separate level; use the graphic EQ low bands.");
      expect(buildAdvice(problem, "sub-level", sub, base).where).not.toMatch(/send or bus/);
    });
    it("a sub run from the main output has no level of its own, so the next fix is used", () => {
      const problem = getProblem("low-end-too-heavy") as Problem;
      const ctx = { ...ctxFor("behringer-xr18"), subFeed: { kind: "main" as const } };
      expect(checkFix({ control: "sub.level", action: "down", amount_db: 3 }, ctx).available).toBe(false);
      const fixes = problem.fixes["sub-level"] as NonNullable<Problem["fixes"][string]>;
      const first = fixes.find((f) => checkFix(f, ctx).available);
      expect(first?.control).not.toBe("sub.level");
    });
  });

  it("clamps the amount to the mixer's step limit and says it did", () => {
    const strong = { control: "channel.fader" as const, channel_of: "main-voice" as const, action: "down" as const, amount_db: 10 };
    const profile = getProfile("behringer-xr18")!;
    const a = buildAdvice(mud, "keys-lowmid", strong, ctxFor("behringer-xr18"));
    expect(a.amountDb).toBe(Math.min(10, profile.stepLimitDb));
    expect(a.limited).toBe(profile.stepLimitDb < 10);
  });
  it("uses the same plain words every time, whatever the variant", () => {
    const words = [0, 1, 2, 4].map((v) => buildAdvice(mud, "keys-lowmid", fix, ctxFor("behringer-xr18", { dominantRole: "keys" }), v).instruction);
    expect(new Set(words).size).toBe(1);
  });
  it("skips a fix for a channel the church does not have, and for gear it lacks", () => {
    const noOrgan = { ...ctxFor("behringer-xr18"), channels: CHANNELS.filter((c) => c.role !== "organ") };
    expect(checkFix({ control: "channel.fader", channel_of: "organ", action: "down", amount_db: 2 }, noOrgan).available).toBe(false);
    const noGeq = ctxFor("behringer-xr18", { gear: { geq: false, subAux: true, comp: false } });
    expect(checkFix({ control: "main.geq", action: "cut", freq_hz: 250, amount_db: 2 }, noGeq).available).toBe(false);
    expect(checkFix({ control: "channel.compressor", channel_of: "main-voice", action: "turn_on" }, ctxFor("yamaha-mg", { gear: { geq: false, subAux: false, comp: false } })).available).toBe(false);
  });
  it("points the likely mic at the main voice, and at the choir in a choir moment", () => {
    const ringing = getProblem("feedback-active") as Problem;
    const f = (ringing.fixes["open-mic-near-speaker"] as NonNullable<Problem["fixes"][string]>)[0]!;
    expect(buildAdvice(ringing, "open-mic-near-speaker", f, ctxFor("behringer-xr18", { moment: "speaking" })).channel?.role).toBe("main-voice");
    expect(buildAdvice(ringing, "open-mic-near-speaker", f, ctxFor("behringer-xr18", { moment: "praise" })).channel?.role).toBe("main-voice");
    expect(buildAdvice(ringing, "open-mic-near-speaker", f, ctxFor("behringer-xr18", { moment: "choir" })).channel?.role).toBe("choir");
  });

  it("builds one short line, with a reason and numbered steps, for every fix of every problem on every mixer profile", () => {
    let built = 0;
    for (const profile of PROFILES) {
      const ctx = ctxFor(profile.id, { dominantRole: "keys" });
      for (const p of PROBLEMS)
        for (const [causeId, fixes] of Object.entries(p.fixes))
          for (const f of fixes) {
            if (!checkFix(f, ctx).available) continue;
            const a = buildAdvice(p, causeId, f, ctx);
            built++;
            const where = `${profile.id} ${p.id} ${causeId}`;
            expect(a.instruction.length, where).toBeLessThanOrEqual(110);
            expect(a.instruction.length, where).toBeGreaterThan(8);
            expect(a.where.length, where).toBeLessThanOrEqual(110);
            expect(a.where.length, where).toBeGreaterThan(8);
            expect(a.reason.split(/\s+/).length, where).toBeLessThanOrEqual(12);
            expect(a.instruction, where).not.toMatch(/ at about |Turn down the .* by about/);
            expect(a.instruction, where).not.toMatch(/undefined|NaN|\{|\}/);
            expect(a.reason.length, where).toBeLessThanOrEqual(140);
            expect(a.steps.length, where).toBeGreaterThanOrEqual(2);
            expect(a.steps[a.steps.length - 1], where).toMatch(/I did it/);
            if (a.amountDb !== null) expect(a.amountDb, where).toBeLessThanOrEqual(profile.stepLimitDb);
          }
    }
    expect(built).toBeGreaterThan(500);
  });
});

describe("the combination validator", () => {
  const ids = PROBLEMS.map((p) => p.id);
  it("accepts the rules in the bank", () => {
    for (const c of COMBINATIONS) expect(validateCombination(c, ids), c.id).toEqual([]);
  });
  it("checks the any-of and after-a-ring rules", () => {
    expect(validateCombination({ id: "x", kind: "suppress", note: "n", when_any_active: ["low-end-too-heavy"], suppress: ["too-quiet-for-moment"] }, ids)).toEqual([]);
    expect(validateCombination({ id: "x", kind: "suppress", note: "n", when_active: ["low-end-too-heavy"], when_any_active: ["low-end-too-heavy"], suppress: ["too-quiet-for-moment"] }, ids).join()).toMatch(/not both/);
    expect(validateCombination({ id: "x", kind: "no_raise_after_ring", note: "n", after_clears: ["feedback-active"], for_s: 30 }, ids)).toEqual([]);
    expect(validateCombination({ id: "x", kind: "no_raise_after_ring", note: "n", after_clears: ["feedback-active"], for_s: 0 }, ids).join()).toMatch(/for_s/);
    expect(validateCombination({ id: "x", kind: "no_raise_after_ring", note: "n", after_clears: ["nonsense"], for_s: 30 }, ids).join()).toMatch(/not a problem/);
  });
});

describe("names inside a sentence", () => {
  it("takes the for an instrument and nothing for a numbered input", async () => {
    const { withThe } = await import("./phrases");
    expect(withThe("Keyboard")).toBe("the keyboard");
    expect(withThe("Lead vocal")).toBe("the lead vocal");
    expect(withThe("Backing voice 2")).toBe("backing voice 2");
    expect(withThe("Main voice")).toBe("the main voice");
  });
});
