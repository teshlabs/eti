import type { InstrumentState } from "./instrument-tracker";

/**
 * What the recogniser hears, in the role groups that channels belong to. Advice names a channel
 * only when its input is playing: "compressor on Keyboard" while the Keyboard row says Not playing
 * sends a volunteer to a channel that is doing nothing. Balance's trusted estimate counts too,
 * because it is measured against what that input sounds like in this room.
 */

const GROUPS_OF: Readonly<Record<string, readonly string[]>> = {
  speech: ["main-voice"],
  singing: ["main-voice", "backing"],
  choir: ["choir"],
  keys: ["keys"],
  piano: ["keys"],
  organ: ["organ"],
  kit: ["kit"],
  perc: ["perc"],
  bass: ["bass"],
  guitar: ["guitar"],
  violin: ["violin"],
  horns: ["horns"],
  talking: ["talking"],
};

/** The role groups heard now plus any whose balance estimate is trusted, or undefined when no recogniser is running (nothing can be held back then). */
export function heardGroups(instruments: readonly InstrumentState[] | null, trusted: readonly string[] = []): string[] | undefined {
  if (instruments === null) return undefined;
  const out = new Set<string>(trusted);
  for (const i of instruments) if (i.present === true) for (const g of GROUPS_OF[i.id] ?? []) out.add(g);
  return [...out];
}

/** True while speech, singing or a choir is heard; undefined when no recogniser is running. */
export function voiceHeard(instruments: readonly InstrumentState[] | null): boolean | undefined {
  if (instruments === null) return undefined;
  return instruments.some((i) => (i.id === "speech" || i.id === "singing" || i.id === "choir") && i.present === true);
}
