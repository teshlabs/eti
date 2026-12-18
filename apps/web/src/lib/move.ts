import type { Advice } from "@eti/knowledge";

/**
 * Which drawing shows the move on the real control: a fader pulled down or pushed up, a knob turned, or nothing
 * when the fix is physical (move a mic, check a cable) and a drawing of a control would mislead.
 */
export type MoveKind = "fader-down" | "fader-up" | "knob-down" | "knob-up" | "button" | null;

const FADERS = new Set(["channel.fader", "main.fader", "sub.level", "channel.monitor_send"]);
const KNOBS = new Set(["channel.gain", "channel.eq", "channel.lowcut", "channel.compressor", "channel.gate", "main.geq"]);
const LOWER = new Set(["down", "cut"]);
const RAISE = new Set(["up", "boost"]);

export function moveKind(fix: Pick<Advice["fix"], "control" | "action">): MoveKind {
  const lower = LOWER.has(fix.action);
  const raise = RAISE.has(fix.action);
  if (FADERS.has(fix.control) && (lower || raise)) return lower ? "fader-down" : "fader-up";
  // A low cut switched on, a mute, a gate turned on: a button, not a turn.
  if (fix.action === "turn_on" || fix.action === "mute" || fix.control === "channel.mute") return "button";
  if (KNOBS.has(fix.control) && (lower || raise)) return lower ? "knob-down" : "knob-up";
  return null;
}

/** "Channel 7" for a numbered input, the name alone otherwise, so the card never shows "Channel 0". */
export function channelLine(channel: Advice["channel"]): string | null {
  if (!channel) return null;
  return channel.n > 0 ? `Channel ${channel.n}` : null;
}
