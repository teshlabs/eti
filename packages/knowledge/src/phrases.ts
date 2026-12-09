import type { ActionId } from "./types";

/**
 * Several ways to say the same thing, so advice repeated across a service does not sound like a
 * machine. Which one is used is chosen from a number the caller passes in, so tests and replays
 * always get the same words.
 */

export const VERBS: Record<ActionId, readonly string[]> = {
  cut: ["Turn down", "Bring down", "Pull back"],
  down: ["Turn down", "Bring down", "Pull back"],
  boost: ["Turn up", "Bring up", "Add a little to"],
  up: ["Turn up", "Bring up", "Lift"],
  mute: ["Mute", "Switch off"],
  turn_on: ["Switch on", "Turn on"],
  check: ["Check", "Look at"],
  move_away: ["Move"],
  move_closer: ["Move"],
  ask: ["Ask"],
};

export function pick<T>(options: readonly T[], variant: number): T {
  return options[Math.abs(Math.trunc(variant)) % options.length] as T;
}

export function verb(action: ActionId, variant: number): string {
  return pick(VERBS[action], variant);
}

/** Fader moves on an analog desk, in what a hand can feel. Provisional until checked on a real desk. */
export function faderFeel(amountDb: number): string {
  if (amountDb <= 2) return "a very small amount, about the width of your fingertip";
  if (amountDb <= 4) return "a little, about the width of your thumb";
  if (amountDb <= 7) return "a clear step, about two fingers' width";
  return "a big step, about a third of the travel";
}

/** A relative knob turn from degrees, for knobs that have no marked centre. */
export function turnFeel(degrees: number): string {
  const hours = Math.max(1, Math.round(Math.abs(degrees) / 30));
  if (hours === 1) return "a small turn, about one hour on the clock face";
  return `about ${hours} hours on the clock face`;
}

export function dbPhrase(amountDb: number): string {
  const rounded = amountDb >= 10 ? Math.round(amountDb) : Math.round(amountDb * 2) / 2;
  return `about ${rounded} dB`;
}

export function hzPhrase(hz: number): string {
  return hz >= 1000 ? `${Math.round((hz / 1000) * 10) / 10} kHz` : `${Math.round(hz)} Hz`;
}
