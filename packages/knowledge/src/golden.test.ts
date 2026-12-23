import { describe, expect, it } from "vitest";
import { bandReach, getProfile, pickEqBand } from "@eti/mixers";
import { PROBLEMS, actsOnVoiceClarity, buildAdvice, checkFix, roleMatches, type ChannelInfo, type MixContext } from "./index";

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

type Row = [profile: string, problem: string, cause: string, instruction: string, where: string, numbers: string | null, setup?: { geq: boolean }];

const GOLDEN: Row[] = [
  ["behringer-xr18", "lowmid-buildup", "keys-lowmid", "Cut some low mids on the keyboard a little.", "Channel 3, Keyboard: EQ, low mid, around 300 Hz.", "-3 dB at 315 Hz, Q 1.4"],
  ["behringer-xr18", "lead-vocal-buried", "band-too-loud", "Reduce the keyboard a little.", "Channel 3, Keyboard: the fader.", "-3 dB on the fader"],
  ["behringer-xr18", "keys-covering-vocals", "keys-too-loud", "Cut some mids on the keyboard a little.", "Channel 3, Keyboard: EQ, low mid, around 800 Hz.", "-3 dB at 800 Hz, Q 1.4"],
  ["behringer-xr18", "too-loud-for-moment", "whole-room-loud", "Reduce the main speakers a little.", "The Main LR fader.", "-3 dB on the main fader"],
  ["behringer-xr18", "low-end-too-heavy", "sub-level", "Reduce the sub a little.", "Bus 6 (Sub): the fader.", "-3 dB on the sub level"],
  ["behringer-xr18", "feedback-active", "open-mic-near-speaker", "Reduce the main voice a little.", "Channel 1, Main voice: the fader.", "-3 dB on the fader"],
  ["behringer-xr18", "boxy-mids", "voice-mic-boxy", "Cut some mids on the main voice a little.", "Channel 1, Main voice: EQ, low mid, around 500 Hz.", "-3 dB at 500 Hz, Q 1.4"],
  ["behringer-xr18", "harsh-upper-mids", "vocal-harsh", "Cut some upper mids on the main voice a little.", "Channel 1, Main voice: EQ, high mid, around 3 kHz.", "-3 dB at 3.2 kHz, Q 1.4"],
  ["behringer-xr18", "voice-distorting", "gain-too-hot", "Reduce the gain on the main voice a little.", "Channel 1, Main voice: the Gain knob.", "-3 dB on the gain"],
  ["behringer-xr18", "low-end-rumble", "rumble-on-mic", "Switch on the low cut on the main voice.", "Channel 1, Main voice: EQ page, low cut.", null],
  ["yamaha-mg", "lowmid-buildup", "keys-lowmid", "Reduce the keyboard a little.", "Channel 3, Keyboard: the fader.", "-2 dB on the fader"],
  ["yamaha-mg", "lead-vocal-buried", "band-too-loud", "Reduce the keyboard a little.", "Channel 3, Keyboard: the fader.", "-3 dB on the fader"],
  ["yamaha-mg", "keys-covering-vocals", "keys-too-loud", "Reduce the keyboard a little.", "Channel 3, Keyboard: the fader.", "-2 dB on the fader"],
  ["yamaha-mg", "too-loud-for-moment", "whole-room-loud", "Reduce the main speakers a little.", "The main faders.", "-3 dB on the main fader"],
  ["yamaha-mg", "low-end-too-heavy", "sub-level", "Reduce the sub on its own amplifier, a small turn down.", "The level knob on the sub itself.", null],
  ["yamaha-mg", "feedback-active", "open-mic-near-speaker", "Reduce the main voice a little.", "Channel 1, Main voice: the fader.", "-3 dB on the fader"],
  ["yamaha-mg", "boxy-mids", "voice-mic-boxy", "Pull down the 500 Hz slider on the graphic EQ a little.", "Graphic EQ, the separate box between the mixer and the speakers: the 500 Hz slider.", "-2 dB at 500 Hz"],
  ["yamaha-mg", "boxy-mids", "voice-mic-boxy", "Hold the mic a little further from the mouth. Too close makes a voice boxy.", "At the stage or the speaker, not on the mixer.", null, { geq: false }],
  ["yamaha-mg", "harsh-upper-mids", "vocal-harsh", "Cut some upper mids on the main voice, a small turn down.", "Channel 1, Main voice: the MID knob.", "-3 dB on MID (2.5 kHz)"],
  ["yamaha-mg", "voice-distorting", "gain-too-hot", "Reduce the gain on the main voice, a small turn down.", "Channel 1, Main voice: the GAIN knob at the top of the strip.", "-3 dB on the gain"],
  ["yamaha-mg", "low-end-rumble", "rumble-on-mic", "Switch on the low cut on the main voice.", "Channel 1, Main voice: the low cut button.", "Low cut on at 80 Hz"],
  ["mackie-profx", "lowmid-buildup", "keys-lowmid", "Reduce the keyboard a little.", "Channel 3, Keyboard: the fader.", "-2 dB on the fader"],
  ["mackie-profx", "lead-vocal-buried", "band-too-loud", "Reduce the keyboard a little.", "Channel 3, Keyboard: the fader.", "-3 dB on the fader"],
  ["mackie-profx", "keys-covering-vocals", "keys-too-loud", "Reduce the keyboard a little.", "Channel 3, Keyboard: the fader.", "-2 dB on the fader"],
  ["mackie-profx", "too-loud-for-moment", "whole-room-loud", "Reduce the main speakers a little.", "The main faders.", "-3 dB on the main fader"],
  ["mackie-profx", "low-end-too-heavy", "sub-level", "Reduce the sub on its own amplifier, a small turn down.", "The level knob on the sub itself.", null],
  ["mackie-profx", "feedback-active", "open-mic-near-speaker", "Reduce the main voice a little.", "Channel 1, Main voice: the fader.", "-3 dB on the fader"],
  ["mackie-profx", "boxy-mids", "voice-mic-boxy", "Pull down the 500 Hz slider on the graphic EQ a little.", "Graphic EQ, on the main mix: the 500 Hz slider.", "-2 dB at 500 Hz"],
  ["mackie-profx", "boxy-mids", "voice-mic-boxy", "Hold the mic a little further from the mouth. Too close makes a voice boxy.", "At the stage or the speaker, not on the mixer.", null, { geq: false }],
  ["mackie-profx", "harsh-upper-mids", "vocal-harsh", "Cut some upper mids on the main voice, a small turn down.", "Channel 1, Main voice: the MID knob.", "-3 dB on MID (2.5 kHz)"],
  ["mackie-profx", "voice-distorting", "gain-too-hot", "Reduce the gain on the main voice, a small turn down.", "Channel 1, Main voice: the GAIN knob at the top of the strip.", "-3 dB on the gain"],
  ["mackie-profx", "low-end-rumble", "rumble-on-mic", "Switch on the low cut on the main voice.", "Channel 1, Main voice: the low cut button.", "Low cut on at 75 Hz"],
  ["yamaha-tf", "lowmid-buildup", "keys-lowmid", "Cut some low mids on the keyboard a little.", "Channel 3, Keyboard: EQ, low mid, around 300 Hz.", "-3 dB at 315 Hz, Q 1.4"],
  ["yamaha-tf", "lead-vocal-buried", "band-too-loud", "Reduce the keyboard a little.", "Channel 3, Keyboard: the fader.", "-3 dB on the fader"],
  ["yamaha-tf", "keys-covering-vocals", "keys-too-loud", "Cut some mids on the keyboard a little.", "Channel 3, Keyboard: EQ, low mid, around 800 Hz.", "-3 dB at 800 Hz, Q 1.4"],
  ["yamaha-tf", "too-loud-for-moment", "whole-room-loud", "Reduce the main speakers a little.", "The Stereo fader.", "-3 dB on the main fader"],
  ["yamaha-tf", "low-end-too-heavy", "sub-level", "Reduce the sub a little.", "Bus 8 (Sub): the fader.", "-3 dB on the sub level"],
  ["yamaha-tf", "feedback-active", "open-mic-near-speaker", "Reduce the main voice a little.", "Channel 1, Main voice: the fader.", "-3 dB on the fader"],
  ["yamaha-tf", "boxy-mids", "voice-mic-boxy", "Cut some mids on the main voice a little.", "Channel 1, Main voice: 1-knob EQ, Vocal.", "1-knob EQ: Vocal, about -3 dB at 500 Hz"],
  ["yamaha-tf", "harsh-upper-mids", "vocal-harsh", "Cut some upper mids on the main voice a little.", "Channel 1, Main voice: 1-knob EQ, Vocal.", "1-knob EQ: Vocal, about -3 dB at 3.2 kHz"],
  ["yamaha-tf", "voice-distorting", "gain-too-hot", "Reduce the gain on the main voice a little.", "Channel 1, Main voice: the Gain knob, until GainFinder is green.", "-3 dB on the gain"],
  ["yamaha-tf", "low-end-rumble", "rumble-on-mic", "Switch on the low cut on the main voice.", "Channel 1, Main voice: EQ page, low cut.", null],
  ["allen-heath-qu", "lowmid-buildup", "keys-lowmid", "Cut some low mids on the keyboard a little.", "Channel 3, Keyboard: EQ, low mid, around 300 Hz.", "-3 dB at 315 Hz, Q 1.4"],
  ["allen-heath-qu", "lead-vocal-buried", "band-too-loud", "Reduce the keyboard a little.", "Channel 3, Keyboard: the fader.", "-3 dB on the fader"],
  ["allen-heath-qu", "keys-covering-vocals", "keys-too-loud", "Cut some mids on the keyboard a little.", "Channel 3, Keyboard: EQ, low mid, around 800 Hz.", "-3 dB at 800 Hz, Q 1.4"],
  ["allen-heath-qu", "too-loud-for-moment", "whole-room-loud", "Reduce the main speakers a little.", "The Main LR fader.", "-3 dB on the main fader"],
  ["allen-heath-qu", "low-end-too-heavy", "sub-level", "Reduce the sub a little.", "Bus 10 (Sub): the fader.", "-3 dB on the sub level"],
  ["allen-heath-qu", "feedback-active", "open-mic-near-speaker", "Reduce the main voice a little.", "Channel 1, Main voice: the fader.", "-3 dB on the fader"],
  ["allen-heath-qu", "boxy-mids", "voice-mic-boxy", "Cut some mids on the main voice a little.", "Channel 1, Main voice: EQ, low mid, around 500 Hz.", "-3 dB at 500 Hz, Q 1.4"],
  ["allen-heath-qu", "harsh-upper-mids", "vocal-harsh", "Cut some upper mids on the main voice a little.", "Channel 1, Main voice: EQ, high mid, around 3 kHz.", "-3 dB at 3.2 kHz, Q 1.4"],
  ["allen-heath-qu", "voice-distorting", "gain-too-hot", "Reduce the gain on the main voice a little.", "Channel 1, Main voice: the Gain knob.", "-3 dB on the gain"],
  ["allen-heath-qu", "low-end-rumble", "rumble-on-mic", "Switch on the low cut on the main voice.", "Channel 1, Main voice: EQ page, low cut.", null],
  ["behringer-flow8", "lowmid-buildup", "keys-lowmid", "Cut some low mids on the keyboard a little.", "Channel 3, Keyboard: EQ, low mid, around 300 Hz.", "-3 dB at 315 Hz, Q 1.4"],
  ["behringer-flow8", "lead-vocal-buried", "band-too-loud", "Reduce the keyboard a little.", "Channel 3, Keyboard: the fader.", "-3 dB on the fader"],
  ["behringer-flow8", "keys-covering-vocals", "keys-too-loud", "Cut some mids on the keyboard a little.", "Channel 3, Keyboard: EQ, low mid, around 800 Hz.", "-3 dB at 800 Hz, Q 1.4"],
  ["behringer-flow8", "too-loud-for-moment", "whole-room-loud", "Reduce the main speakers a little.", "The Main LR fader.", "-3 dB on the main fader"],
  ["behringer-flow8", "low-end-too-heavy", "sub-level", "Reduce the sub a little.", "Monitor 2 (Sub): the fader.", "-3 dB on the sub level"],
  ["behringer-flow8", "feedback-active", "open-mic-near-speaker", "Reduce the main voice a little.", "Channel 1, Main voice: the fader.", "-3 dB on the fader"],
  ["behringer-flow8", "boxy-mids", "voice-mic-boxy", "Cut some mids on the main voice a little.", "Channel 1, Main voice: EQ, low mid, around 500 Hz.", "-3 dB at 500 Hz, Q 1.4"],
  ["behringer-flow8", "harsh-upper-mids", "vocal-harsh", "Cut some upper mids on the main voice a little.", "Channel 1, Main voice: EQ, high mid, around 3 kHz.", "-3 dB at 3.2 kHz, Q 1.4"],
  ["behringer-flow8", "voice-distorting", "gain-too-hot", "Run EZ-Gain on the main voice.", "Channel 1, Main voice: EZ-Gain.", null],
  ["behringer-flow8", "low-end-rumble", "rumble-on-mic", "Switch on the low cut on the main voice.", "Channel 1, Main voice: EQ page, low cut.", null],
  ["other-analog-3-0-0", "lowmid-buildup", "keys-lowmid", "Reduce the keyboard a little.", "Channel 3, Keyboard: the fader.", "-2 dB on the fader"],
  ["other-analog-3-0-0", "lead-vocal-buried", "band-too-loud", "Reduce the keyboard a little.", "Channel 3, Keyboard: the fader.", "-3 dB on the fader"],
  ["other-analog-3-0-0", "keys-covering-vocals", "keys-too-loud", "Reduce the keyboard a little.", "Channel 3, Keyboard: the fader.", "-2 dB on the fader"],
  ["other-analog-3-0-0", "too-loud-for-moment", "whole-room-loud", "Reduce the main speakers a little.", "The main faders.", "-3 dB on the main fader"],
  ["other-analog-3-0-0", "low-end-too-heavy", "sub-level", "Reduce the sub on its own amplifier, a small turn down.", "The level knob on the sub itself.", null],
  ["other-analog-3-0-0", "feedback-active", "open-mic-near-speaker", "Reduce the main voice a little.", "Channel 1, Main voice: the fader.", "-3 dB on the fader"],
  ["other-analog-3-0-0", "boxy-mids", "voice-mic-boxy", "Pull down the 500 Hz slider on the graphic EQ a little.", "Graphic EQ, the separate box between the mixer and the speakers: the 500 Hz slider.", "-2 dB at 500 Hz"],
  ["other-analog-3-0-0", "boxy-mids", "voice-mic-boxy", "Hold the mic a little further from the mouth. Too close makes a voice boxy.", "At the stage or the speaker, not on the mixer.", null, { geq: false }],
  ["other-analog-3-0-0", "harsh-upper-mids", "vocal-harsh", "Cut some upper mids on the main voice, a small turn down.", "Channel 1, Main voice: the MID knob.", "-3 dB on MID (2.5 kHz)"],
  ["other-analog-3-0-0", "voice-distorting", "gain-too-hot", "Reduce the gain on the main voice, a small turn down.", "Channel 1, Main voice: the GAIN knob at the top of the strip.", "-3 dB on the gain"],
  ["other-analog-3-0-0", "low-end-rumble", "rumble-on-mic", "Switch on the low cut on the main voice.", "Channel 1, Main voice: the low cut button.", "Low cut on at 80 Hz"],
];

function ctxFor(profileId: string, geq = true): MixContext {
  const profile = getProfile(profileId);
  if (!profile) throw new Error(profileId);
  // The sub on its own bus when the desk has buses, otherwise on the knob of its own amplifier; one stage monitor on the first send.
  const buses = profile.sends.filter((x) => x.kind === "bus");
  const lastBus = buses[buses.length - 1];
  const subFeed: MixContext["subFeed"] = profile.kind === "digital" && lastBus ? { kind: "bus", send: lastBus.id } : { kind: "own-knob" };
  const first = profile.sends.find((x) => x.kind === "bus" || x.kind === "aux");
  return { profile, channels: CHANNELS, gear: { geq, subAux: true, comp: true }, moment: "worship", dominantRole: "keys", subFeed, stageMonitors: 1, monitorFeeds: first ? [{ monitor: "Monitor 1", send: first.id }] : [] };
}

describe("golden sentences", () => {
  it("covers the XR18, Yamaha MG, Mackie ProFX, TF, Qu, FLOW 8 and Other for ten problems", () => {
    expect(new Set(GOLDEN.map((r) => r[0])).size).toBe(7);
    expect(new Set(GOLDEN.map((r) => r[1])).size).toBe(10);
  });

  for (const [profileId, problemId, causeId, instruction, where, numbers, setup] of GOLDEN) {
    it(`${profileId}: ${problemId}${setup?.geq === false ? " (no graphic EQ)" : ""}`, () => {
      const problem = PROBLEMS.find((p) => p.id === problemId);
      if (!problem) throw new Error(problemId);
      const ctx = ctxFor(profileId, setup?.geq ?? true);
      const fix = problem.fixes[causeId]?.find((f) => checkFix(f, ctx).available);
      if (!fix) throw new Error(`${problemId} ${causeId}`);
      const a = buildAdvice(problem, causeId, fix, ctx);
      expect(a.instruction).toBe(instruction);
      expect(a.where).toBe(where);
      expect(a.numbers).toBe(numbers);
      expect(a.instruction.length).toBeLessThanOrEqual(110);
      expect(a.where.length).toBeLessThanOrEqual(110);
      expect(a.reason.split(/\s+/).length).toBeLessThanOrEqual(12);
      // The rule behind the sentence, not only its words: a band named is one the pitch can reach, within an
      // octave, and a voice is never cut through the words.
      if (fix.control === "channel.eq" && a.channel !== null) {
        const hz = fix.freq_hz as number;
        const choice = pickEqBand(ctx.profile, hz, a.channel.n);
        expect(choice, "a band is named").not.toBeNull();
        if (choice) {
          expect(bandReach(choice.band, hz, { rangesUnsourced: ctx.profile.rangesUnsourced }).reachable).toBe(true);
          expect(choice.octavesAway).toBeLessThanOrEqual(1);
          const voice = ["main-voice", "backing", "choir"].some((r) => roleMatches(a.channel!.role, r));
          if (voice && fix.action === "cut" && hz < 1000) expect(actsOnVoiceClarity(choice.band, hz)).toBe(false);
        }
      }
      // The plain line never carries a number or a clock position.
      // (A graphic EQ slider is named by its printed pitch, so that is the one place a pitch is said.)
      expect(a.instruction).not.toMatch(fix.control === "main.geq" ? /\d+ ?dB|o'clock/ : /\d+ ?(dB|Hz|kHz)|o'clock/);
    });
  }

  it("a voice that is boxy at 500 Hz is never sent to the MID knob on a simple desk", () => {
    const problem = PROBLEMS.find((p) => p.id === "boxy-mids")!;
    for (const id of ["yamaha-mg", "mackie-profx", "other-analog-3-0-0", "behringer-xenyx", "mackie-vlz", "generic-analog"]) {
      for (const geq of [true, false]) {
        const ctx = ctxFor(id, geq);
        const fix = problem.fixes["voice-mic-boxy"]!.find((f) => checkFix(f, ctx).available);
        const a = buildAdvice(problem, "voice-mic-boxy", fix!, ctx);
        const said = `${a.instruction} ${a.where} ${a.steps.join(" ")} ${a.numbers ?? ""}`;
        expect(said, id).not.toMatch(/MID|LOW|HIGH/);
        expect(fix!.control).toBe(geq ? "main.geq" : "physical.mic_technique");
      }
    }
  });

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
