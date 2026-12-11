import { eqKnobHour, eqKnobTurn, pickEqBand, type MixerProfile } from "@eti/mixers";
import type { Moment } from "@eti/ml";
import { dbPhrase, faderFeel, hzPhrase, turnFeel, verb } from "./phrases";
import { BAND_GROUPS, roleMatches } from "./roles";
import type { ChannelRole, Fix, Problem } from "./types";

/**
 * The sentence builder. Deterministic: it takes a chosen problem, cause and fix, the mixer profile
 * and the channel map, and fills a small grammar. No AI is involved, so every instruction can be
 * produced with the network off.
 *
 *   [symptom]. [action phrase] [place phrase] [amount phrase]. [why].
 */

export interface ChannelInfo {
  n: number;
  role: string;
  name: string;
}

export interface Gear {
  geq: boolean;
  subAux: boolean;
  comp: boolean;
}

export interface MixContext {
  /**
   * True only when the church has said every EQ knob is at its flat middle position. Unknown
   * (the default) means advice is given as a turn from wherever the knob is now, because a knob
   * that has been touched does not start at 12 o'clock and an absolute position would send the
   * volunteer to the wrong place.
   */
  knobsAtCentre?: boolean;
  profile: MixerProfile;
  channels: readonly ChannelInfo[];
  gear: Gear;
  moment: Moment | null;
  /** What this church calls the main speakers: Main, House, FOH or PA. Default Main. */
  mainWord?: string;
  /** Role of the most prominent instrument right now, if the engine knows. */
  dominantRole?: string | null;
}

/** The channel a role stands for, or null when this church has none. */
export function resolveChannel(role: ChannelRole, ctx: MixContext): ChannelInfo | null {
  const first = (r: string): ChannelInfo | null => ctx.channels.find((c) => roleMatches(c.role, r)) ?? null;
  if (role === "likely_mic") {
    // The main voice leads except in a choir moment, where the choir is the voice to watch.
    const order = ctx.moment === "choir" ? ["choir", "main-voice", "backing"] : ["main-voice", "choir", "backing"];
    for (const r of order) {
      const c = first(r);
      if (c) return c;
    }
    return null;
  }
  if (role === "dominant_instrument") {
    if (ctx.dominantRole) {
      const c = first(ctx.dominantRole);
      if (c) return c;
    }
    for (const r of BAND_GROUPS) {
      const c = first(r);
      if (c) return c;
    }
    return null;
  }
  return first(role);
}

const label = (c: ChannelInfo): string => `Channel ${c.n} (${c.name})`;

export interface FixCheck {
  available: boolean;
  /** 0 to 1: how likely a volunteer is to get this done right with the controls they have. */
  fixability: number;
  reason?: string;
}

export function checkFix(fix: Fix, ctx: MixContext): FixCheck {
  const { profile } = ctx;
  if (fix.control.startsWith("channel.") && fix.channel_of !== undefined && resolveChannel(fix.channel_of, ctx) === null) {
    return { available: false, fixability: 0, reason: "No channel for this in your setup" };
  }
  switch (fix.control) {
    case "channel.eq": {
      const choice = pickEqBand(profile, fix.freq_hz as number);
      return { available: true, fixability: choice.exact ? 1 : choice.octavesAway <= 1 ? 0.7 : 0.45 };
    }
    case "channel.lowcut":
      return profile.lowCut.available ? { available: true, fixability: 1 } : { available: false, fixability: 0, reason: "This mixer has no low cut" };
    case "channel.compressor":
      return profile.kind === "digital" || ctx.gear.comp ? { available: true, fixability: 0.8 } : { available: false, fixability: 0, reason: "No compressor on this mixer" };
    case "channel.gate":
      return profile.kind === "digital" ? { available: true, fixability: 0.8 } : { available: false, fixability: 0, reason: "No gate on this mixer" };
    case "channel.monitor_send":
      return profile.sends.some((s) => s.kind === "aux") ? { available: true, fixability: 0.9 } : { available: false, fixability: 0, reason: "No aux send on this mixer" };
    case "main.geq":
      return ctx.gear.geq ? { available: true, fixability: 0.9 } : { available: false, fixability: 0, reason: "No graphic EQ on the speakers" };
    case "sub.level":
      return { available: true, fixability: profile.kind === "digital" || ctx.gear.subAux ? 1 : 0.8 };
    case "physical.mic_position":
    case "physical.mic_technique":
    case "physical.cable":
    case "physical.speaker":
    case "physical.room":
      // These need a person to walk somewhere or ask someone, which is slower and less certain.
      return { available: true, fixability: 0.7 };
    default:
      return { available: true, fixability: 1 };
  }
}

export interface Advice {
  problemId: string;
  causeId: string;
  fix: Fix;
  /** The amount actually advised, after the mixer's step limit. */
  amountDb: number | null;
  /** True when the amount was cut down to the mixer's step limit. */
  limited: boolean;
  channel: ChannelInfo | null;
  symptom: string;
  /** The one line of instruction. */
  instruction: string;
  reason: string;
  /** All three in order, for a plain text view. */
  sentence: string;
  /** Short plain notes about what the mixer will and will not do. */
  notes: string[];
  /** Numbered steps for the Learn screen, ending with "I did it". */
  steps: string[];
}

const MAX_INSTRUCTION = 170;

interface Built {
  instruction: string;
  steps: string[];
  notes: string[];
}

export function buildAdvice(problem: Problem, causeId: string, fix: Fix, ctx: MixContext, variant = 0): Advice {
  const { profile } = ctx;
  const channel = fix.channel_of === undefined ? null : resolveChannel(fix.channel_of, ctx);
  const requested = fix.amount_db ?? null;
  const amountDb = requested === null ? null : Math.min(requested, profile.stepLimitDb);
  const limited = requested !== null && amountDb !== null && amountDb < requested;
  const built = compose(fix, channel, amountDb, ctx, variant);
  const instruction = fit(built.instruction);
  const reason = problem.words.why;
  return {
    problemId: problem.id,
    causeId,
    fix,
    amountDb,
    limited,
    channel,
    symptom: problem.words.symptom,
    instruction,
    reason,
    sentence: `${problem.words.symptom}. ${instruction} ${reason}`,
    notes: limited ? [...built.notes, `Smaller than ideal: this mixer is best moved in small steps.`] : built.notes,
    steps: [...built.steps, `Tap "I did it". Etí listens again and tells you if it helped.`],
  };
}

/** One line: if a sentence runs long, the pitch clause goes first, since the control and the amount matter more. */
function fit(text: string): string {
  if (text.length <= MAX_INSTRUCTION) return text;
  const withoutPitch = text.replace(/ at about [0-9.]+ ?k?Hz/, "");
  return withoutPitch.length <= MAX_INSTRUCTION ? withoutPitch : withoutPitch.slice(0, MAX_INSTRUCTION - 1).replace(/[ ,;:]+\S*$/, "") + ".";
}

function amountText(fix: Fix, amountDb: number, ctx: MixContext): string {
  const { profile } = ctx;
  const dir = fix.action === "cut" || fix.action === "down" ? -1 : 1;
  if (fix.control === "channel.eq") {
    const band = pickEqBand(profile, fix.freq_hz as number).band;
    if (profile.knobs.style === "clock") {
      const span = profile.knobs.spanDegrees ?? 270;
      // An absolute clock position is only right when the knob is known to start at 12 o'clock.
      if (ctx.knobsAtCentre === true) return `from 12 o'clock to about ${eqKnobHour(band, span, dir * amountDb)} o'clock`;
      const turn = eqKnobTurn(band, span, dir * amountDb);
      return `by turning it ${turn.direction} about ${turn.hours === 1 ? "an hour" : `${turn.hours} hours`} on the clock face`;
    }
    return `by ${dbPhrase(amountDb)}`;
  }
  if (fix.control === "channel.gain" || fix.control === "channel.monitor_send") {
    if (profile.knobs.style === "clock") {
      const range = fix.control === "channel.gain" ? profile.gain.maxDb - profile.gain.minDb : 40;
      return `by ${turnFeel(amountDb * ((profile.knobs.spanDegrees ?? 270) / range))}`;
    }
    return `by ${dbPhrase(amountDb)}`;
  }
  if (fix.control === "sub.level" && !(profile.kind === "digital" || ctx.gear.subAux)) {
    return `by ${turnFeel(amountDb * 10)}`;
  }
  if (fix.control === "channel.fader" || fix.control === "main.fader" || fix.control === "sub.level") {
    return profile.kind === "analog" ? faderFeel(amountDb) : `by ${dbPhrase(amountDb)}`;
  }
  return `by ${dbPhrase(amountDb)}`;
}

function compose(fix: Fix, channel: ChannelInfo | null, amountDb: number | null, ctx: MixContext, variant: number): Built {
  const { profile } = ctx;
  const v = verb(fix.action, variant);
  const who = channel ? label(channel) : "the channel";
  const amt = amountDb === null ? "" : amountText(fix, amountDb, ctx);
  const notes: string[] = [];
  const analog = profile.kind === "analog";

  switch (fix.control) {
    case "channel.eq": {
      const hz = fix.freq_hz as number;
      const choice = pickEqBand(profile, hz);
      const band = choice.band;
      const f = band.frequency;
      if (!choice.exact) {
        const at = f.mode === "fixed" ? hzPhrase(f.hz) : `${hzPhrase(f.minHz)} to ${hzPhrase(f.maxHz)}`;
        notes.push(`This ${band.name} control works at ${at}, so it will not land exactly on ${hzPhrase(hz)}.`);
      }
      const pitch = f.mode === "sweep" ? ` at about ${hzPhrase(hz)}` : "";
      const what = analog ? `the ${band.name} knob` : `the ${band.name} EQ band`;
      const instruction = `${v} ${what} on ${who}${pitch}, ${amt}.`;
      const steps = analog
        ? [`Find ${who}.`, ctx.knobsAtCentre === true ? `Find its ${band.name} knob. It should sit at 12 o'clock, pointing straight up.` : `Find its ${band.name} knob and note where it points now.`, `${v} that knob ${amt}.`]
        : [`Open the mixer screen and go to ${who}.`, `Open its EQ and find the ${band.name} band.`, `${v} the ${band.name} band ${amt}${f.mode === "sweep" ? `, near ${hzPhrase(hz)}` : ""}.`];
      return { instruction, steps, notes };
    }
    case "channel.fader":
      return {
        instruction: `${v} the ${who} fader ${amt}.`,
        steps: [`Find ${who}.`, `Find its fader${analog ? ", the slider at the bottom" : ""}.`, `${v} it ${amt}.`],
        notes,
      };
    case "channel.gain":
      return {
        instruction: `${v} the ${profile.gain.name} knob on ${who} ${amt}.`,
        steps: [`Find ${who}.`, `Find its ${profile.gain.name} knob at the top of the strip.`, `${v} it ${amt}. Watch the red light go out.`],
        notes,
      };
    case "channel.lowcut": {
      const hz = fix.freq_hz ?? profile.lowCut.hz;
      const pitch = hz ? ` at ${hzPhrase(hz)}` : "";
      return {
        instruction: `${v} the low cut on ${who}${profile.lowCut.type === "sweep" ? pitch : ""}.`,
        steps: [`Find ${who}.`, `Find the low cut button. It is often marked LOW CUT, HPF or with a small slope symbol.`, `${v} it.`],
        notes,
      };
    }
    case "channel.mute":
      return { instruction: `Mute ${who}. ${fix.hint ?? ""}`.trim(), steps: [`Find ${who}.`, `Press its MUTE button.`], notes };
    case "channel.compressor":
      return {
        instruction: fix.hint ? `${fix.hint}` : `${v} the compressor on ${who}.`,
        steps: [`Find ${who}.`, `Open its dynamics or compressor section.`, `${v} the compressor. A gentle setting is enough.`],
        notes,
      };
    case "channel.gate":
      return { instruction: `${v} the gate on ${who}.`, steps: [`Find ${who}.`, `Open its dynamics or gate section.`, `${v} the gate.`], notes };
    case "channel.monitor_send": {
      const aux = profile.sends.find((s) => s.kind === "aux")?.name ?? "the monitor send";
      return {
        instruction: `${v} the ${aux} send on ${who} ${amt}.`,
        steps: [`Find ${who}.`, `Find its ${aux} send, the one that feeds the stage monitors.`, `${v} it ${amt}.`],
        notes,
      };
    }
    case "sub.level": {
      const onMixer = profile.kind === "digital" || ctx.gear.subAux;
      return {
        instruction: onMixer ? `${v} the sub level on the mixer ${amt}.` : `${v} the level knob on the sub's own amplifier ${amt}.`,
        steps: onMixer
          ? [`Find the send or bus that feeds the sub.`, `${v} it ${amt}.`]
          : [`Go to the sub's amplifier, usually beside the sub.`, `${v} its level knob ${amt}.`],
        notes,
      };
    }
    case "main.fader": {
      // Profiles name the mains in their own words ("main faders", "Main LR"); add "fader" only when it is not already there.
      const board = /fader/i.test(profile.mains.name) ? profile.mains.name : `${profile.mains.name} fader`;
      // The church's own word comes first, with the board's name beside it so the control can still be found.
      const name = ctx.mainWord && ctx.mainWord !== "Main" ? `${ctx.mainWord} (${board})` : board;
      return { instruction: `${v} the ${name} ${amt}.`, steps: [`Find the ${name}.`, `${v} it ${amt}.`], notes };
    }
    case "main.geq": {
      const hz = fix.freq_hz as number;
      const eq = profile.mainEq;
      // A desk with no graphic EQ of its own sends the main mix through a separate box, which the volunteer has to find.
      const where = eq.type === "none" ? "the separate box between the mixer and the speakers" : eq.where || "on the mixer";
      return {
        instruction: `${v} the ${hzPhrase(hz)} slider on the graphic EQ ${amt}.`,
        steps: [`Find the graphic EQ (${where}).`, `Find the slider marked ${hzPhrase(hz)}.`, `${v} it ${amt}.`],
        notes,
      };
    }
    default: {
      // Physical: the hint is already a full sentence in the bank's own words.
      const text = fix.hint ?? `${v} it.`;
      return { instruction: text, steps: [text], notes };
    }
  }
}
