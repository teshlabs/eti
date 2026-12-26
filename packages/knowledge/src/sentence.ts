import { eqKnobHour, monitorSends, pickEqBand, type EqBand, type MixerProfile } from "@eti/mixers";
import type { Moment } from "@eti/ml";
import { amountWord, hzPhrase, knobAmount, mainName, nearestThirdOctave, regionWord, withThe } from "./phrases";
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

/** Where the sub gets its sound, as the volunteer said it on the Mixer screen. */
export type SubFeed = { kind: "bus"; send: string } | { kind: "main" } | { kind: "own-knob" };

/** Which send feeds which stage monitor. */
export interface MonitorFeed {
  monitor: string;
  send: string;
}

export interface MixContext {
  /** Stage monitors counted in Setup. With none, no advice touches a monitor send. */
  stageMonitors?: number;
  monitorFeeds?: readonly MonitorFeed[];
  subFeed?: SubFeed | undefined;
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
  /**
   * The role groups (main-voice, keys, kit and so on) the recogniser hears now or whose balance
   * estimate is trusted. A named instrument's channel resolves only if its group is here: advice
   * must not tell anyone to touch a channel that is not playing. Left out (tests and the evaluation
   * set), nothing is held back.
   */
  heard?: readonly string[];
  /**
   * The parts the level reader can put its finger on right now, as roles. It heard them itself, so
   * `heard` does not hold them back.
   */
  levelParts?: Partial<Record<LevelPartRole, string>>;
  /** True while speech or singing is heard. The likely mic resolves only then. Left out, it is not held back. */
  voiceHeard?: boolean;
}

/** The same context with nothing held back, for a ring: it is dangerous with nobody on the mic, and the open mic is the likely cause. */
export function ungated(ctx: MixContext): MixContext {
  const copy: MixContext = { ...ctx };
  delete copy.heard;
  delete copy.voiceHeard;
  return copy;
}

export type LevelPartRole = "loud_part" | "warmth_part" | "body_part" | "clarity_part";

/** The channel a role stands for, or null when this church has none. */
export function resolveChannel(role: ChannelRole, ctx: MixContext): ChannelInfo | null {
  const first = (r: string): ChannelInfo | null => ctx.channels.find((c) => roleMatches(c.role, r)) ?? null;
  const isHeard = (group: string): boolean => ctx.heard === undefined || ctx.heard.includes(group);
  if (role === "likely_mic") {
    if (ctx.voiceHeard === false) return null;
    // The main voice leads except in a choir moment, where the choir is the voice to watch.
    const order = ctx.moment === "choir" ? ["choir", "main-voice", "backing"] : ["main-voice", "choir", "backing"];
    for (const r of order) {
      const c = first(r);
      if (c) return c;
    }
    return null;
  }
  if (role === "loud_part" || role === "warmth_part" || role === "body_part" || role === "clarity_part") {
    const part = ctx.levelParts?.[role];
    return part ? first(part) : null;
  }
  if (role === "dominant_instrument") {
    if (ctx.dominantRole && isHeard(ctx.dominantRole)) {
      const c = first(ctx.dominantRole);
      if (c) return c;
    }
    // With no loudest instrument named, the first one that is playing and that this church has; never one that is silent.
    for (const r of BAND_GROUPS) {
      if (!isHeard(r)) continue;
      const c = first(r);
      if (c) return c;
    }
    return null;
  }
  return isHeard(role) ? first(role) : null;
}

export interface FixCheck {
  available: boolean;
  /** 0 to 1: how likely a volunteer is to get this done right with the controls they have. */
  fixability: number;
  reason?: string;
}

const isVoiceRole = (role: string): boolean => roleMatches(role, "main-voice") || roleMatches(role, "backing") || roleMatches(role, "choir");

/**
 * The 1 to 4 kHz range carries the consonants that make words understood. A band acts there when
 * it is a sweep set into that range, a fixed bell inside it, a high shelf whose corner is below
 * 4 kHz, or a low shelf whose corner is above 1 kHz. A cut meant for a pitch below 1 kHz must never
 * land there on a voice, whatever the profile data says: it would take the words out of a talk.
 */
export function actsOnVoiceClarity(band: EqBand, hz: number): boolean {
  if (hz >= 1000) return false;
  const f = band.frequency;
  if (f.mode === "sweep") {
    // The band is set as near the wanted pitch as its range allows.
    const set = Math.min(f.maxHz, Math.max(f.minHz, hz));
    return set >= 1000 && set <= 4000;
  }
  if (band.shape === "shelf-high") return f.hz < 4000;
  if (band.shape === "shelf-low") return f.hz > 1000;
  return f.hz >= 1000 && f.hz <= 4000;
}

export function checkFix(fix: Fix, ctx: MixContext): FixCheck {
  const { profile } = ctx;
  if (fix.control.startsWith("channel.") && fix.channel_of !== undefined && resolveChannel(fix.channel_of, ctx) === null) {
    // Said differently when the church has the channel but it is silent, so Learn does not tell them to add an input they already have.
    const exists = resolveChannel(fix.channel_of, ungated(ctx)) !== null;
    return { available: false, fixability: 0, reason: exists ? "Etí does not hear that input playing right now" : "No channel for this in your setup" };
  }
  switch (fix.control) {
    case "channel.eq": {
      const hz = fix.freq_hz as number;
      const channel = fix.channel_of === undefined ? null : resolveChannel(fix.channel_of, ctx);
      const choice = pickEqBand(profile, hz, channel?.n);
      if (choice === null) return { available: false, fixability: 0, reason: `No knob on this channel reaches ${hzPhrase(hz)}` };
      if (channel !== null && fix.action === "cut" && isVoiceRole(channel.role) && actsOnVoiceClarity(choice.band, hz)) {
        return { available: false, fixability: 0, reason: "A cut there would make the voice harder to understand" };
      }
      return { available: true, fixability: choice.fixability };
    }
    case "channel.lowcut":
      return profile.lowCut.available ? { available: true, fixability: 1 } : { available: false, fixability: 0, reason: "This mixer has no low cut" };
    case "channel.compressor":
      return profile.kind === "digital" || ctx.gear.comp ? { available: true, fixability: 0.8 } : { available: false, fixability: 0, reason: "No compressor on this mixer" };
    case "channel.gate":
      return profile.kind === "digital" ? { available: true, fixability: 0.8 } : { available: false, fixability: 0, reason: "No gate on this mixer" };
    case "channel.monitor_send":
      // A send is only a monitor send if there is a stage monitor for it to feed, and an aux or a bus (never an effects send) to feed it from.
      if ((ctx.stageMonitors ?? 0) < 1) return { available: false, fixability: 0, reason: "No stage monitor in your setup" };
      return monitorSends(profile).length > 0 ? { available: true, fixability: 0.9 } : { available: false, fixability: 0, reason: "No aux or bus send on this mixer" };
    case "main.geq":
      return ctx.gear.geq ? { available: true, fixability: 0.9 } : { available: false, fixability: 0, reason: "No graphic EQ on the speakers" };
    case "sub.level":
      // A sub run from the main output has no level of its own; the next fix (the graphic EQ low bands) is used instead.
      if (ctx.subFeed?.kind === "main") return { available: false, fixability: 0, reason: "Your sub has no separate level" };
      if (ctx.subFeed?.kind === "bus") return { available: true, fixability: 1 };
      if (ctx.subFeed?.kind === "own-knob") return { available: true, fixability: 0.8 };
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
  /** The one line for the volunteer: verb, what, how much. */
  instruction: string;
  /** Where to find the control on this family's board or app. */
  where: string;
  /** The engineer's line, shown only with "Show numbers" on. Null when there is no number to give. */
  numbers: string | null;
  reason: string;
  /** All three in order, for a plain text view. */
  sentence: string;
  /** Short plain notes about what the mixer will and will not do. */
  notes: string[];
  /** Numbered steps for the Learn screen, ending with "I did it". */
  steps: string[];
}

const MAX_INSTRUCTION = 110;

interface Built {
  instruction: string;
  where: string;
  numbers: string | null;
  steps: string[];
  notes: string[];
}

/**
 * `variant` is kept so callers need not change, but the words no longer vary: a volunteer
 * learns one plain phrase for each move, and the same move always reads the same.
 */
export function buildAdvice(problem: Problem, causeId: string, fix: Fix, ctx: MixContext, variant = 0): Advice {
  void variant;
  const { profile } = ctx;
  const channel = fix.channel_of === undefined ? null : resolveChannel(fix.channel_of, ctx);
  const requested = fix.amount_db ?? null;
  const amountDb = requested === null ? null : Math.min(requested, profile.stepLimitDb);
  const limited = requested !== null && amountDb !== null && amountDb < requested;
  const built = compose(fix, channel, amountDb, ctx);
  // A desk with its own feedback finder says so wherever a ring is the problem, so the volunteer knows the tool is there.
  if (profile.mainEq.feedbackAssistant && (problem.id === "monitor-feedback" || problem.id === "feedback-active")) {
    built.notes.push("Your mixer has a Feedback Assistant on the mixes. Turn it on and it will find the ringing pitch for you.");
  }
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
    where: built.where,
    numbers: built.numbers,
    reason,
    sentence: `${problem.words.symptom}. ${instruction} ${reason}`,
    notes: limited ? [...built.notes, `Smaller than ideal: this mixer is best moved in small steps.`] : built.notes,
    steps: [...built.steps, `Tap "I did it". Etí listens again and tells you if it helped.`],
  };
}

/** One line: if a sentence runs long, cut at a word and end it, since the verb and the thing matter most. */
function fit(text: string): string {
  if (text.length <= MAX_INSTRUCTION) return text;
  return text.slice(0, MAX_INSTRUCTION - 1).replace(/[ ,;:]+\S*$/, "") + ".";
}

const signed = (db: number): string => `${db < 0 ? "-" : "+"}${Math.abs(Math.round(db * 2) / 2)} dB`;

function direction(fix: Fix): "up" | "down" {
  return fix.action === "cut" || fix.action === "down" || fix.action === "mute" ? "down" : "up";
}

/** The amount phrase for a control: words for a hand on a fader, a small turn for a knob. */
function amountPhrase(fix: Fix, amountDb: number | null, ctx: MixContext, knob: boolean): string {
  if (amountDb === null) return "";
  const word = amountWord(amountDb);
  // Knobs have no dB marked, and a clock position is only right when the church says the knobs sit at the middle.
  if (knob && ctx.profile.knobs.style === "clock") return knobAmount(word, direction(fix));
  return word;
}

/** Knobs on an analog desk, where the instruction ends in a turn rather than an amount of level. */
const isKnob = (fix: Fix, ctx: MixContext): boolean => ctx.profile.knobs.style === "clock" && (fix.control === "channel.eq" || fix.control === "channel.gain" || fix.control === "channel.monitor_send");

function atCentreNote(fix: Fix, band: { gainRangeDb: [number, number] }, ctx: MixContext, amountDb: number): string | null {
  if (ctx.knobsAtCentre !== true || ctx.profile.knobs.style !== "clock" || fix.control !== "channel.eq") return null;
  const span = ctx.profile.knobs.spanDegrees ?? 270;
  const sign = direction(fix) === "down" ? -1 : 1;
  return `The knob should sit at 12 o'clock now. Move it to about ${eqKnobHour(band as Parameters<typeof eqKnobHour>[0], span, sign * amountDb)} o'clock.`;
}

function compose(fix: Fix, channel: ChannelInfo | null, amountDb: number | null, ctx: MixContext): Built {
  const { profile } = ctx;
  const dir = direction(fix);
  const thing = channel ? withThe(channel.name) : "that channel";
  const place = channel ? `Channel ${channel.n}, ${channel.name}` : "The channel";
  const amt = amountPhrase(fix, amountDb, ctx, isKnob(fix, ctx));
  const notes: string[] = [];
  const analog = profile.kind === "analog";
  const down = dir === "down";
  const withAmt = (base: string): string => (amt === "" ? `${base}.` : isKnob(fix, ctx) ? `${base}, ${amt}.` : `${base} ${amt}.`);

  switch (fix.control) {
    case "channel.eq": {
      const hz = fix.freq_hz as number;
      const choice = pickEqBand(profile, hz, channel?.n);
      if (choice === null) {
        // checkFix refuses this fix, so it is never offered; this keeps a direct call from crashing.
        const text = `No knob on this channel reaches ${hzPhrase(hz)}.`;
        return { instruction: text, where: text, numbers: null, steps: [text], notes };
      }
      const band = choice.band;
      const f = band.frequency;
      if (!choice.exact) {
        const at = f.mode === "fixed" ? hzPhrase(f.hz) : `${hzPhrase(f.minHz)} to ${hzPhrase(f.maxHz)}`;
        notes.push(`This ${band.name} control works at ${at}, so it will not land exactly on ${hzPhrase(hz)}.`);
      }
      const region = regionWord(hz);
      const instruction = withAmt(down ? `Cut some ${region} on ${thing}` : `Add some ${region} to ${thing}`);
      const bandName = band.name.toLowerCase();
      // A one-knob EQ is the quick way to a vocal sound, so a voice is sent there on desks that have one.
      const oneKnob = profile.oneKnob?.eq && channel !== null && roleMatches(channel.role, "main-voice") ? profile.oneKnob.eq : null;
      const where = oneKnob
        ? `${place}: ${oneKnob.name}, ${oneKnob.options[0]}.`
        : analog
          ? `${place}: the ${band.name} knob.`
          : `${place}: EQ, ${bandName}${f.mode === "sweep" ? `, around ${hzPhrase(hz)}` : ""}.`;
      const q = band.hasQ && band.shape === "bell" ? ", Q 1.4" : "";
      const dbTxt = amountDb === null ? "" : signed(down ? -amountDb : amountDb);
      const numbers = amountDb === null ? null : oneKnob ? `${oneKnob.name}: ${oneKnob.options[0]}, about ${dbTxt} at ${hzPhrase(nearestThirdOctave(hz))}` : analog ? `${dbTxt} on ${band.name}${f.mode === "fixed" ? ` (${hzPhrase(f.hz)})` : ` near ${hzPhrase(nearestThirdOctave(hz))}`}` : `${dbTxt} at ${hzPhrase(nearestThirdOctave(hz))}${q}`;
      const centre = amountDb === null ? null : atCentreNote(fix, band, ctx, amountDb);
      const steps = analog
        ? [`Find channel ${channel?.n ?? ""}, ${channel?.name ?? "the channel"}.`.replace("channel , ", "the channel, "), centre ? `Find its ${band.name} knob. It should sit at 12 o'clock, pointing straight up.` : `Find its ${band.name} knob and note where it points now.`, centre ?? `Turn it ${dir === "down" ? "left" : "right"}: ${amt}.`]
        : [`Open the mixer screen and go to ${place.toLowerCase().replace(/^channel/, "channel")}.`, oneKnob ? `Open its ${oneKnob.name} and pick ${oneKnob.options.join(" or ")}.` : `Open its EQ and find the ${band.name} band.`, `${down ? "Pull" : "Push"} the ${band.name} band ${amt}${f.mode === "sweep" ? `, near ${hzPhrase(hz)}` : ""}.`];
      return { instruction, where, numbers, steps, notes };
    }
    case "channel.fader": {
      const instruction = withAmt(down ? `Reduce ${thing}` : `Bring up ${thing}`);
      const feel = analog && amountDb !== null ? ` A little is about the width of your thumb.` : "";
      return {
        instruction,
        where: `${place}: the fader.`,
        numbers: amountDb === null ? null : `${signed(down ? -amountDb : amountDb)} on the fader`,
        steps: [`Find ${place}.`, `Find its fader${analog ? ", the slider at the bottom" : ""}.`, `${down ? "Pull it down" : "Push it up"} ${amt}.${feel}`],
        notes,
      };
    }
    case "channel.gain": {
      const assist = profile.gainAssist;
      if (assist?.mode === "auto") {
        // The desk sets the gain itself, so the first move is to run that, not to turn a knob by hand.
        return {
          instruction: `Run ${assist.name} on ${thing}.`,
          where: `${place}: ${assist.name}.`,
          numbers: null,
          steps: [`Find ${place}.`, `Run ${assist.name}. Ask the speaker to talk or sing at their usual level while it listens.`],
          notes,
        };
      }
      const until = assist?.mode === "meter" ? `, until ${assist.name} is ${assist.target ?? "green"}` : "";
      return {
        instruction: withAmt(down ? `Reduce the gain on ${thing}` : `Increase the gain on ${thing}`),
        where: `${place}: the ${profile.gain.name} knob${analog ? " at the top of the strip" : ""}${until}.`,
        numbers: amountDb === null ? null : `${signed(down ? -amountDb : amountDb)} on the ${profile.gain.name.toLowerCase()}`,
        steps: [`Find ${place}.`, `Find its ${profile.gain.name} knob at the top of the strip.`, `${down ? "Turn it down" : "Turn it up"}: ${amt}. ${assist?.mode === "meter" ? `Watch ${assist.name} until it is ${assist.target ?? "green"}.` : "Watch the red light go out."}`],
        notes,
      };
    }
    case "channel.lowcut": {
      const hz = fix.freq_hz ?? profile.lowCut.hz;
      const sweep = profile.lowCut.type === "sweep";
      return {
        instruction: `Switch on the low cut on ${thing}.`,
        where: analog ? `${place}: the low cut button.` : `${place}: EQ page, low cut.`,
        numbers: hz ? `Low cut on at ${hzPhrase(sweep ? hz : (profile.lowCut.hz ?? hz))}` : null,
        steps: [`Find ${place}.`, `Find the low cut button. It is often marked LOW CUT, HPF or with a small slope symbol.`, `Switch it on.`],
        notes,
      };
    }
    case "channel.mute":
      return { instruction: `Mute ${thing}.`, where: `${place}: the MUTE button.`, numbers: null, steps: [`Find ${place}.`, `Press its MUTE button.`], notes };
    case "channel.compressor":
      return {
        instruction: fix.hint ? fix.hint : `Switch on the compressor on ${thing}.`,
        where: `${place}: ${analog ? "the compressor" : "dynamics, compressor"}.`,
        numbers: null,
        steps: [`Find ${place}.`, `Open its dynamics or compressor section.`, `Switch on the compressor. A gentle setting is enough.`],
        notes,
      };
    case "channel.gate":
      return { instruction: `Switch on the gate on ${thing}.`, where: `${place}: dynamics, gate.`, numbers: null, steps: [`Find ${place}.`, `Open its dynamics or gate section.`, `Switch on the gate.`], notes };
    case "channel.monitor_send": {
      // The first stage monitor named on the Mixer screen. Without that, say only that it is the send to the stage monitor.
      const feed = ctx.monitorFeeds?.[0];
      const send = feed === undefined ? undefined : profile.sends.find((x) => x.id === feed.send);
      const sendName = send?.name ?? null;
      const knob = sendName === null ? "the send to the stage monitor" : analog ? `the ${sendName.toUpperCase()} knob (the monitor send)` : `the send to ${sendName} (${feed?.monitor})`;
      if ((ctx.monitorFeeds?.length ?? 0) > 1) notes.push("You have more than one stage monitor. Start with the one that rings.");
      return {
        instruction: withAmt(down ? `Turn down the stage monitor for ${thing}` : `Bring up the stage monitor for ${thing}`),
        where: `${place}: ${knob}.`,
        numbers: amountDb === null ? null : `${signed(down ? -amountDb : amountDb)} on ${sendName ?? "the monitor send"}`,
        steps: [`Find ${place}.`, `Find ${knob}, the one that feeds the stage monitors.`, `${down ? "Turn it down" : "Turn it up"}: ${amt}.`],
        notes,
      };
    }
    case "sub.level": {
      const feed = ctx.subFeed;
      const send = feed?.kind === "bus" ? profile.sends.find((x) => x.id === feed.send) : undefined;
      const onMixer = feed === undefined ? profile.kind === "digital" || ctx.gear.subAux : feed.kind === "bus";
      const turn = !onMixer && amountDb !== null ? knobAmount(amountWord(amountDb), dir) : amt;
      const where =
        feed?.kind === "main"
          ? "Your sub has no separate level; use the graphic EQ low bands."
          : feed?.kind === "bus"
            ? analog
              ? `${send?.name.toUpperCase() ?? "AUX"} master knob (the sub).`
              : `${send?.name ?? "The sub bus"} (Sub): the fader.`
            : feed?.kind === "own-knob"
              ? "The level knob on the sub itself."
              : onMixer
                ? "The fader or knob that sets the sub's level."
                : "The level knob on the sub's own amplifier.";
      return {
        instruction: onMixer ? `${down ? "Reduce" : "Bring up"} the sub ${turn}.` : `${down ? "Reduce" : "Bring up"} the sub on its own amplifier, ${turn}.`,
        where,
        numbers: amountDb === null || !onMixer ? null : `${signed(down ? -amountDb : amountDb)} on the sub level`,
        steps: onMixer ? [`Find the sub's level. ${where}`, `${down ? "Turn it down" : "Turn it up"}: ${turn}.`] : [`Go to the sub's amplifier, usually beside the sub.`, `Turn its level knob ${dir}: ${turn}.`],
        notes,
      };
    }
    case "main.fader": {
      const name = mainName(ctx.mainWord);
      const board = /fader/i.test(profile.mains.name) ? profile.mains.name : `${profile.mains.name} fader`;
      return {
        instruction: withAmt(`${down ? "Reduce" : "Bring up"} ${name}`),
        where: `The ${board}${ctx.mainWord && ctx.mainWord !== "Main" ? ` (what you call ${ctx.mainWord})` : ""}.`,
        numbers: amountDb === null ? null : `${signed(down ? -amountDb : amountDb)} on the main fader`,
        steps: [`Find the ${board}.`, `${down ? "Pull it down" : "Push it up"} ${amt}.`],
        notes,
      };
    }
    case "main.geq": {
      const hz = fix.freq_hz as number;
      const eq = profile.mainEq;
      const where = eq.type === "none" ? "the separate box between the mixer and the speakers" : eq.where || "on the mixer";
      const slider = hzPhrase(nearestThirdOctave(hz));
      return {
        instruction: withAmt(`${down ? "Pull down" : "Push up"} the ${slider} slider on the graphic EQ`),
        where: `Graphic EQ, ${where}: the ${slider} slider.`,
        numbers: amountDb === null ? null : `${signed(down ? -amountDb : amountDb)} at ${slider}`,
        steps: [`Find the graphic EQ (${where}).`, `Find the slider marked ${slider}.`, `${down ? "Pull" : "Push"} it ${amt}.`],
        notes,
      };
    }
    default: {
      // Physical: the hint is already a full sentence in the bank's own words.
      const text = fix.hint ?? "Check it.";
      return { instruction: text, where: "At the stage or the speaker, not on the mixer.", numbers: null, steps: [text], notes };
    }
  }
}
