import type { Instrument } from "@eti/ml";
import type { InstrumentState } from "./instrument-tracker";

/**
 * Round 3: what each church instrument entry means for the mix. The engine reads the entries the
 * recogniser reports; these tables turn them into the role groups channels belong to, and into the
 * thirteen words the knowledge bank's conditions are written in (a bank condition "singing is
 * present" holds when a lead or backing vocal entry is playing). Family entries stand for a claim the
 * recogniser could not narrow down, so "voices" counts as a voice whatever kind it turns out to be.
 */

/** Role groups (as channels are grouped in Setup) that an entry, when playing, says are in use. */
export const ROLE_GROUPS_OF: Readonly<Record<string, readonly string[]>> = {
  voices: ["main-voice"],
  speech: ["main-voice"],
  "lead-vocal": ["main-voice", "backing"],
  "backing-vocals": ["backing"],
  "congregation-singing": [],
  choir: ["choir"],
  keys: ["keys"],
  organ: ["organ"],
  drums: ["kit"],
  kit: ["kit"],
  percussion: ["perc"],
  "talking-drum": ["talking"],
  bass: ["bass"],
  guitars: ["guitar"],
  strings: ["violin"],
  horns: ["horns"],
  woodwind: ["horns"],
};

/** The entries that stand for each of the knowledge bank's instrument words. */
export const ENTRIES_FOR: Readonly<Record<Instrument, readonly string[]>> = {
  speech: ["speech"],
  singing: ["lead-vocal", "backing-vocals"],
  choir: ["choir"],
  keys: ["keys"],
  piano: ["acoustic-piano"],
  organ: ["organ"],
  kit: ["drums"],
  perc: ["percussion"],
  bass: ["bass"],
  guitar: ["guitars"],
  violin: ["strings"],
  horns: ["horns", "woodwind"],
  talking: ["talking-drum"],
};

/** Which channel role a playing entry points at when one instrument stands out. Most specific first wins on a tie of score. */
export const DOMINANT_ROLE_OF: Readonly<Record<string, string>> = {
  "acoustic-piano": "piano",
  "electric-piano": "keys",
  "synth-pad": "keys",
  "synth-lead": "keys",
  organ: "organ",
  drums: "kit",
  kit: "kit",
  "electronic-kit": "kit",
  percussion: "perc",
  bass: "bass",
  guitars: "guitar",
  strings: "violin",
  horns: "horns",
  woodwind: "horns",
};

/** Every entry that is a voice, family first. A state list may carry only some of them (a test, an old recording). */
export const VOICE_ENTRIES: readonly string[] = ["voices", "speech", "lead-vocal", "backing-vocals", "choir", "congregation-singing"];
/** Every entry that is a drum or percussion, which explains a low thump without a voice. */
export const BEAT_ENTRIES: readonly string[] = ["drums", "kit", "electronic-kit", "percussion"];

/** True when any entry is playing, false when all are known not to be, null when the recogniser cannot say. */
export function anyPlaying(instruments: readonly InstrumentState[] | null, ids: readonly string[]): boolean | null {
  if (instruments === null) return null;
  const states = ids.map((id) => instruments.find((i) => i.id === id)).filter((i): i is InstrumentState => i !== undefined);
  if (states.some((s) => s.present === true)) return true;
  if (states.length > 0 && states.every((s) => s.present === false)) return false;
  return null;
}

/** The knowledge bank's view: each of its instrument words, true, false or null. */
export function bankInstruments(instruments: readonly InstrumentState[] | null): Partial<Record<Instrument, boolean | null>> {
  const out: Partial<Record<Instrument, boolean | null>> = {};
  if (instruments === null) return out;
  for (const [word, ids] of Object.entries(ENTRIES_FOR) as Array<[Instrument, readonly string[]]>) out[word] = anyPlaying(instruments, ids);
  return out;
}
