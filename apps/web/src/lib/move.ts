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

/**
 * The amount with the direction in its sign. The advice carries the size of the step on its own, so a fader
 * pulled down by 3 dB must read "-3 dB" on the card, never "+3 dB" beside an instruction to bring it down.
 */
export function signedAmount(fix: Pick<Advice["fix"], "action">, amountDb: number | null): string | null {
  if (amountDb === null || amountDb === 0) return null;
  const size = Math.abs(amountDb);
  if (LOWER.has(fix.action)) return `-${size} dB`;
  if (RAISE.has(fix.action)) return `+${size} dB`;
  return null;
}

/**
 * The control part of "Channel 7, Keyboard: the fader." The card already names the channel above it, so
 * repeating it word for word under itself only adds reading; the part after the colon is what is new.
 */
export function controlLine(where: string, channel: Advice["channel"]): string {
  const colon = where.indexOf(": ");
  if (!channel || colon < 0) return where;
  const head = where.slice(0, colon);
  if (!head.includes(channel.name) && !(channel.n > 0 && head.includes(String(channel.n)))) return where;
  const rest = where.slice(colon + 2);
  return rest.charAt(0).toUpperCase() + rest.slice(1);
}
