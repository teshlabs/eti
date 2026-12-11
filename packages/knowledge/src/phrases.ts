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

/**
 * Daniel's amount words. "A little" is 2 to 3 dB, "a bit more" 3 to 4, "a clear step" 5 to 6;
 * anything under 2 dB is still "a little", because there is no smaller word a hand can act on.
 */
export type AmountWord = "a little" | "a bit more" | "a clear step";

export function amountWord(amountDb: number): AmountWord {
  if (amountDb <= 3) return "a little";
  if (amountDb <= 4) return "a bit more";
  return "a clear step";
}

/** The same amounts for a knob with no dB marked on it. */
export function knobAmount(word: AmountWord, direction: "up" | "down"): string {
  const size = word === "a clear step" ? "a bigger turn" : "a small turn";
  return `${size} ${direction}`;
}

/**
 * How a volunteer says a channel's name aloud: the catalogue's "Keyboard or piano" is said
 * "keyboard", and a first capital is dropped unless the name is an acronym or proper noun.
 */
export function spoken(name: string): string {
  const first = name.split(" or ")[0] ?? name;
  const trimmed = first.trim();
  if (trimmed.length > 1 && /[A-Z]/.test(trimmed[0] ?? "") && /[a-z]/.test(trimmed[1] ?? "")) return trimmed[0]!.toLowerCase() + trimmed.slice(1);
  return trimmed;
}

/**
 * An input as it reads inside a sentence: "the keyboard", "the lead vocal". A numbered input is a label, not a thing,
 * so it takes no article: "backing voice 2".
 */
export function withThe(name: string): string {
  const said = spoken(name);
  if (/\d$/.test(said) || /^(the|a|an) /i.test(said)) return said;
  return `the ${said}`;
}

/** What a volunteer calls the part of the sound at a pitch. */
export function regionWord(hz: number): string {
  if (hz < 120) return "low end";
  if (hz < 400) return "low mids";
  if (hz < 1000) return "mids";
  if (hz < 3500) return "upper mids";
  if (hz < 7000) return "bite";
  return "top end";
}

/** How the church's word for the main speakers reads in a sentence. */
export function mainName(word: string | undefined): string {
  if (word === undefined || word === "Main") return "the main speakers";
  return word === "FOH" || word === "PA" ? word : word.toLowerCase();
}

const THIRD_OCTAVES = [20, 25, 31.5, 40, 50, 63, 80, 100, 125, 160, 200, 250, 315, 400, 500, 630, 800, 1000, 1250, 1600, 2000, 2500, 3150, 4000, 5000, 6300, 8000, 10000, 12500, 16000, 20000];

/** The ISO third-octave centre nearest a pitch: the figures on a graphic EQ and what an engineer would say. */
export function nearestThirdOctave(hz: number): number {
  let best = THIRD_OCTAVES[0]!;
  for (const f of THIRD_OCTAVES) if (Math.abs(Math.log(f / hz)) < Math.abs(Math.log(best / hz))) best = f;
  return best;
}
