import { describe, expect, it } from "vitest";
import { getProfile } from "@eti/mixers";
import { PROBLEMS, buildAdvice, checkFix, type ChannelInfo, type MixContext } from "./index";

/**
 * Golden sentences: what a volunteer reads for the ten most common problems on seven kinds of
 * mixer. A change to the wording must change this file on purpose. Daniel's voice: a plain verb,
 * the instrument's name, a relative amount; numbers only on the engineer line.
 */

const CHANNELS: ChannelInfo[] = [
  { n: 1, role: "main-voice", name: "Main voice" },
  { n: 2, role: "backing", name: "Backing voice 1" },
  { n: 3, role: "keys", name: "Keyboard" },
  { n: 4, role: "snare", name: "Snare" },
  { n: 5, role: "bass", name: "Bass guitar" },
];

type Row = [profile: string, problem: string, cause: string, instruction: string, where: string, numbers: string | null];

const GOLDEN: Row[] = [
  ["behringer-xr18", "lowmid-buildup", "keys-lowmid", "Cut some low mids on keyboard a little.", "Channel 3, Keyboard: EQ, low mid, around 300 Hz.", "-3 dB at 315 Hz, Q 1.4"],
  ["behringer-xr18", "lead-vocal-buried", "band-too-loud", "Reduce keyboard a little.", "Channel 3, Keyboard: the fader.", "-3 dB on the fader"],
  ["behringer-xr18", "keys-covering-vocals", "keys-too-loud", "Cut some mids on keyboard a little.", "Channel 3, Keyboard: EQ, low mid, around 800 Hz.", "-3 dB at 800 Hz, Q 1.4"],
  ["behringer-xr18", "too-loud-for-moment", "whole-room-loud", "Reduce the main speakers a little.", "The Main LR fader.", "-3 dB on the main fader"],
  ["behringer-xr18", "sub-too-heavy", "sub-level", "Reduce the sub a little.", "The send or bus that feeds the sub.", "-3 dB on the sub level"],
  ["behringer-xr18", "feedback-active", "open-mic-near-speaker", "Reduce the main voice a little.", "Channel 1, Main voice: the fader.", "-3 dB on the fader"],
  ["behringer-xr18", "boxy-mids", "voice-mic-boxy", "Cut some mids on the main voice a little.", "Channel 1, Main voice: EQ, low mid, around 500 Hz.", "-3 dB at 500 Hz, Q 1.4"],
  ["behringer-xr18", "harsh-upper-mids", "vocal-harsh", "Cut some upper mids on the main voice a little.", "Channel 1, Main voice: EQ, high mid, around 3 kHz.", "-3 dB at 3.2 kHz, Q 1.4"],
  ["behringer-xr18", "voice-distorting", "gain-too-hot", "Reduce the gain on the main voice a little.", "Channel 1, Main voice: the Gain knob.", "-3 dB on the gain"],
  ["behringer-xr18", "low-end-rumble", "rumble-on-mic", "Switch on the low cut on the main voice.", "Channel 1, Main voice: EQ page, low cut.", null],
  ["yamaha-mg", "lowmid-buildup", "keys-lowmid", "Cut some low mids on keyboard, a small turn down.", "Channel 3, Keyboard: the LOW knob.", "-3 dB on LOW (100 Hz)"],
  ["yamaha-mg", "lead-vocal-buried", "band-too-loud", "Reduce keyboard a little.", "Channel 3, Keyboard: the fader.", "-3 dB on the fader"],
  ["yamaha-mg", "keys-covering-vocals", "keys-too-loud", "Cut some mids on keyboard, a small turn down.", "Channel 3, Keyboard: the MID knob.", "-3 dB on MID (2.5 kHz)"],
  ["yamaha-mg", "too-loud-for-moment", "whole-room-loud", "Reduce the main speakers a little.", "The main faders.", "-3 dB on the main fader"],
  ["yamaha-mg", "sub-too-heavy", "sub-level", "Reduce the sub a little.", "The send or bus that feeds the sub.", "-3 dB on the sub level"],
  ["yamaha-mg", "feedback-active", "open-mic-near-speaker", "Reduce the main voice a little.", "Channel 1, Main voice: the fader.", "-3 dB on the fader"],
  ["yamaha-mg", "boxy-mids", "voice-mic-boxy", "Cut some mids on the main voice, a small turn down.", "Channel 1, Main voice: the MID knob.", "-3 dB on MID (2.5 kHz)"],
  ["yamaha-mg", "harsh-upper-mids", "vocal-harsh", "Cut some upper mids on the main voice, a small turn down.", "Channel 1, Main voice: the MID knob.", "-3 dB on MID (2.5 kHz)"],
  ["yamaha-mg", "voice-distorting", "gain-too-hot", "Reduce the gain on the main voice, a small turn down.", "Channel 1, Main voice: the GAIN knob at the top of the strip.", "-3 dB on the gain"],
  ["yamaha-mg", "low-end-rumble", "rumble-on-mic", "Switch on the low cut on the main voice.", "Channel 1, Main voice: the low cut button.", "Low cut on at 80 Hz"],
  ["mackie-profx", "lowmid-buildup", "keys-lowmid", "Cut some low mids on keyboard, a small turn down.", "Channel 3, Keyboard: the LOW knob.", "-3 dB on LOW (80 Hz)"],
  ["mackie-profx", "lead-vocal-buried", "band-too-loud", "Reduce keyboard a little.", "Channel 3, Keyboard: the fader.", "-3 dB on the fader"],
  ["mackie-profx", "keys-covering-vocals", "keys-too-loud", "Cut some mids on keyboard, a small turn down.", "Channel 3, Keyboard: the MID knob.", "-3 dB on MID (2.5 kHz)"],
  ["mackie-profx", "too-loud-for-moment", "whole-room-loud", "Reduce the main speakers a little.", "The main faders.", "-3 dB on the main fader"],
  ["mackie-profx", "sub-too-heavy", "sub-level", "Reduce the sub a little.", "The send or bus that feeds the sub.", "-3 dB on the sub level"],
  ["mackie-profx", "feedback-active", "open-mic-near-speaker", "Reduce the main voice a little.", "Channel 1, Main voice: the fader.", "-3 dB on the fader"],
  ["mackie-profx", "boxy-mids", "voice-mic-boxy", "Cut some mids on the main voice, a small turn down.", "Channel 1, Main voice: the MID knob.", "-3 dB on MID (2.5 kHz)"],
  ["mackie-profx", "harsh-upper-mids", "vocal-harsh", "Cut some upper mids on the main voice, a small turn down.", "Channel 1, Main voice: the MID knob.", "-3 dB on MID (2.5 kHz)"],
  ["mackie-profx", "voice-distorting", "gain-too-hot", "Reduce the gain on the main voice, a small turn down.", "Channel 1, Main voice: the GAIN knob at the top of the strip.", "-3 dB on the gain"],
  ["mackie-profx", "low-end-rumble", "rumble-on-mic", "Switch on the low cut on the main voice.", "Channel 1, Main voice: the low cut button.", "Low cut on at 75 Hz"],
  ["yamaha-tf", "lowmid-buildup", "keys-lowmid", "Cut some low mids on keyboard a little.", "Channel 3, Keyboard: EQ, low mid, around 300 Hz.", "-3 dB at 315 Hz, Q 1.4"],
  ["yamaha-tf", "lead-vocal-buried", "band-too-loud", "Reduce keyboard a little.", "Channel 3, Keyboard: the fader.", "-3 dB on the fader"],
  ["yamaha-tf", "keys-covering-vocals", "keys-too-loud", "Cut some mids on keyboard a little.", "Channel 3, Keyboard: EQ, low mid, around 800 Hz.", "-3 dB at 800 Hz, Q 1.4"],
  ["yamaha-tf", "too-loud-for-moment", "whole-room-loud", "Reduce the main speakers a little.", "The Stereo fader.", "-3 dB on the main fader"],
  ["yamaha-tf", "sub-too-heavy", "sub-level", "Reduce the sub a little.", "The send or bus that feeds the sub.", "-3 dB on the sub level"],
  ["yamaha-tf", "feedback-active", "open-mic-near-speaker", "Reduce the main voice a little.", "Channel 1, Main voice: the fader.", "-3 dB on the fader"],
  ["yamaha-tf", "boxy-mids", "voice-mic-boxy", "Cut some mids on the main voice a little.", "Channel 1, Main voice: 1-knob EQ, Vocal.", "1-knob EQ: Vocal, about -3 dB at 500 Hz"],
  ["yamaha-tf", "harsh-upper-mids", "vocal-harsh", "Cut some upper mids on the main voice a little.", "Channel 1, Main voice: 1-knob EQ, Vocal.", "1-knob EQ: Vocal, about -3 dB at 3.2 kHz"],
  ["yamaha-tf", "voice-distorting", "gain-too-hot", "Reduce the gain on the main voice a little.", "Channel 1, Main voice: the Gain knob.", "-3 dB on the gain"],
  ["yamaha-tf", "low-end-rumble", "rumble-on-mic", "Switch on the low cut on the main voice.", "Channel 1, Main voice: EQ page, low cut.", null],
  ["allen-heath-qu", "lowmid-buildup", "keys-lowmid", "Cut some low mids on keyboard a little.", "Channel 3, Keyboard: EQ, low mid, around 300 Hz.", "-3 dB at 315 Hz, Q 1.4"],
  ["allen-heath-qu", "lead-vocal-buried", "band-too-loud", "Reduce keyboard a little.", "Channel 3, Keyboard: the fader.", "-3 dB on the fader"],
  ["allen-heath-qu", "keys-covering-vocals", "keys-too-loud", "Cut some mids on keyboard a little.", "Channel 3, Keyboard: EQ, low mid, around 800 Hz.", "-3 dB at 800 Hz, Q 1.4"],
  ["allen-heath-qu", "too-loud-for-moment", "whole-room-loud", "Reduce the main speakers a little.", "The Main LR fader.", "-3 dB on the main fader"],
  ["allen-heath-qu", "sub-too-heavy", "sub-level", "Reduce the sub a little.", "The send or bus that feeds the sub.", "-3 dB on the sub level"],
  ["allen-heath-qu", "feedback-active", "open-mic-near-speaker", "Reduce the main voice a little.", "Channel 1, Main voice: the fader.", "-3 dB on the fader"],
  ["allen-heath-qu", "boxy-mids", "voice-mic-boxy", "Cut some mids on the main voice a little.", "Channel 1, Main voice: EQ, low mid, around 500 Hz.", "-3 dB at 500 Hz, Q 1.4"],
  ["allen-heath-qu", "harsh-upper-mids", "vocal-harsh", "Cut some upper mids on the main voice a little.", "Channel 1, Main voice: EQ, high mid, around 3 kHz.", "-3 dB at 3.2 kHz, Q 1.4"],
  ["allen-heath-qu", "voice-distorting", "gain-too-hot", "Reduce the gain on the main voice a little.", "Channel 1, Main voice: the Gain knob.", "-3 dB on the gain"],
  ["allen-heath-qu", "low-end-rumble", "rumble-on-mic", "Switch on the low cut on the main voice.", "Channel 1, Main voice: EQ page, low cut.", null],
  ["behringer-flow8", "lowmid-buildup", "keys-lowmid", "Cut some low mids on keyboard a little.", "Channel 3, Keyboard: EQ, low mid, around 300 Hz.", "-3 dB at 315 Hz, Q 1.4"],
  ["behringer-flow8", "lead-vocal-buried", "band-too-loud", "Reduce keyboard a little.", "Channel 3, Keyboard: the fader.", "-3 dB on the fader"],
  ["behringer-flow8", "keys-covering-vocals", "keys-too-loud", "Cut some mids on keyboard a little.", "Channel 3, Keyboard: EQ, low mid, around 800 Hz.", "-3 dB at 800 Hz, Q 1.4"],
  ["behringer-flow8", "too-loud-for-moment", "whole-room-loud", "Reduce the main speakers a little.", "The Main LR fader.", "-3 dB on the main fader"],
  ["behringer-flow8", "sub-too-heavy", "sub-level", "Reduce the sub a little.", "The send or bus that feeds the sub.", "-3 dB on the sub level"],
  ["behringer-flow8", "feedback-active", "open-mic-near-speaker", "Reduce the main voice a little.", "Channel 1, Main voice: the fader.", "-3 dB on the fader"],
  ["behringer-flow8", "boxy-mids", "voice-mic-boxy", "Cut some mids on the main voice a little.", "Channel 1, Main voice: EQ, low mid, around 500 Hz.", "-3 dB at 500 Hz, Q 1.4"],
  ["behringer-flow8", "harsh-upper-mids", "vocal-harsh", "Cut some upper mids on the main voice a little.", "Channel 1, Main voice: EQ, high mid, around 3 kHz.", "-3 dB at 3.2 kHz, Q 1.4"],
  ["behringer-flow8", "voice-distorting", "gain-too-hot", "Reduce the gain on the main voice a little.", "Channel 1, Main voice: the Gain knob.", "-3 dB on the gain"],
  ["behringer-flow8", "low-end-rumble", "rumble-on-mic", "Switch on the low cut on the main voice.", "Channel 1, Main voice: EQ page, low cut.", null],
  ["other-analog-3-0-0", "lowmid-buildup", "keys-lowmid", "Cut some low mids on keyboard, a small turn down.", "Channel 3, Keyboard: the LOW knob.", "-3 dB on LOW (80 Hz)"],
  ["other-analog-3-0-0", "lead-vocal-buried", "band-too-loud", "Reduce keyboard a little.", "Channel 3, Keyboard: the fader.", "-3 dB on the fader"],
  ["other-analog-3-0-0", "keys-covering-vocals", "keys-too-loud", "Cut some mids on keyboard, a small turn down.", "Channel 3, Keyboard: the MID knob.", "-3 dB on MID (2.5 kHz)"],
  ["other-analog-3-0-0", "too-loud-for-moment", "whole-room-loud", "Reduce the main speakers a little.", "The main faders.", "-3 dB on the main fader"],
  ["other-analog-3-0-0", "sub-too-heavy", "sub-level", "Reduce the sub a little.", "The send or bus that feeds the sub.", "-3 dB on the sub level"],
  ["other-analog-3-0-0", "feedback-active", "open-mic-near-speaker", "Reduce the main voice a little.", "Channel 1, Main voice: the fader.", "-3 dB on the fader"],
  ["other-analog-3-0-0", "boxy-mids", "voice-mic-boxy", "Cut some mids on the main voice, a small turn down.", "Channel 1, Main voice: the MID knob.", "-3 dB on MID (2.5 kHz)"],
  ["other-analog-3-0-0", "harsh-upper-mids", "vocal-harsh", "Cut some upper mids on the main voice, a small turn down.", "Channel 1, Main voice: the MID knob.", "-3 dB on MID (2.5 kHz)"],
  ["other-analog-3-0-0", "voice-distorting", "gain-too-hot", "Reduce the gain on the main voice, a small turn down.", "Channel 1, Main voice: the GAIN knob at the top of the strip.", "-3 dB on the gain"],
  ["other-analog-3-0-0", "low-end-rumble", "rumble-on-mic", "Switch on the low cut on the main voice.", "Channel 1, Main voice: the low cut button.", "Low cut on at 80 Hz"],
];

function ctxFor(profileId: string): MixContext {
  const profile = getProfile(profileId);
  if (!profile) throw new Error(profileId);
  return { profile, channels: CHANNELS, gear: { geq: true, subAux: true, comp: true }, moment: "worship", dominantRole: "keys" };
}

describe("golden sentences", () => {
  it("covers the XR18, Yamaha MG, Mackie ProFX, TF, Qu, FLOW 8 and Other for ten problems", () => {
    expect(new Set(GOLDEN.map((r) => r[0])).size).toBe(7);
    expect(new Set(GOLDEN.map((r) => r[1])).size).toBe(10);
  });

  for (const [profileId, problemId, causeId, instruction, where, numbers] of GOLDEN) {
    it(`${profileId}: ${problemId}`, () => {
      const problem = PROBLEMS.find((p) => p.id === problemId);
      if (!problem) throw new Error(problemId);
      const ctx = ctxFor(profileId);
      const fix = problem.fixes[causeId]?.find((f) => checkFix(f, ctx).available);
      if (!fix) throw new Error(`${problemId} ${causeId}`);
      const a = buildAdvice(problem, causeId, fix, ctx);
      expect(a.instruction).toBe(instruction);
      expect(a.where).toBe(where);
      expect(a.numbers).toBe(numbers);
      expect(a.instruction.length).toBeLessThanOrEqual(110);
      expect(a.where.length).toBeLessThanOrEqual(110);
      expect(a.reason.split(/\s+/).length).toBeLessThanOrEqual(12);
      // The plain line never carries a number or a clock position.
      expect(a.instruction).not.toMatch(/\d+ ?(dB|Hz|kHz)|o'clock/);
    });
  }

  it("never says more than the profile's step limit, and uses Daniel's amount words", () => {
    const problem = PROBLEMS.find((p) => p.id === "too-loud-for-moment")!;
    const fix = { control: "main.fader" as const, action: "down" as const, amount_db: 10 };
    const ctx = ctxFor("behringer-xr18");
    const a = buildAdvice(problem, "whole-room-loud", fix, ctx);
    expect(a.amountDb).toBe(ctx.profile.stepLimitDb);
    expect(a.instruction).toBe("Reduce the main speakers a little.");
    const mid = buildAdvice(problem, "whole-room-loud", { ...fix, amount_db: 3.5 }, { ...ctx, profile: { ...ctx.profile, stepLimitDb: 6 } });
    expect(mid.instruction).toBe("Reduce the main speakers a bit more.");
    const big = buildAdvice(problem, "whole-room-loud", { ...fix, amount_db: 6 }, { ...ctx, profile: { ...ctx.profile, stepLimitDb: 6 } });
    expect(big.instruction).toBe("Reduce the main speakers a clear step.");
  });

  it("bringing something up uses the same words the other way", () => {
    const problem = PROBLEMS.find((p) => p.id === "lead-vocal-buried")!;
    const a = buildAdvice(problem, "band-too-loud", { control: "channel.fader", channel_of: "main-voice", action: "up", amount_db: 3 }, ctxFor("behringer-xr18"));
    expect(a.instruction).toBe("Bring up the main voice a little.");
    expect(a.numbers).toBe("+3 dB on the fader");
  });

  it("uses the church's word for the main speakers", () => {
    const problem = PROBLEMS.find((p) => p.id === "too-loud-for-moment")!;
    const fix = { control: "main.fader" as const, action: "down" as const, amount_db: 3 };
    expect(buildAdvice(problem, "whole-room-loud", fix, { ...ctxFor("behringer-xr18"), mainWord: "House" }).instruction).toBe("Reduce house a little.");
    expect(buildAdvice(problem, "whole-room-loud", fix, { ...ctxFor("behringer-xr18"), mainWord: "FOH" }).instruction).toBe("Reduce FOH a little.");
  });

  it("every why line in the bank is 12 words or fewer", () => {
    for (const p of PROBLEMS) expect(p.words.why.split(/\s+/).length, p.id).toBeLessThanOrEqual(12);
  });
});
