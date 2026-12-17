import { ROLE_GROUPS_OF, VOICE_ENTRIES, anyPlaying } from "./entry-roles";
import type { InstrumentState } from "./instrument-tracker";

/**
 * What the recogniser hears, in the role groups that channels belong to. Advice names a channel
 * only when its input is playing: "compressor on Keyboard" while the Keyboard row says Not playing
 * sends a volunteer to a channel that is doing nothing. Balance's trusted estimate counts too,
 * because it is measured against what that input sounds like in this room.
 */


/** The role groups heard now plus any whose balance estimate is trusted, or undefined when no recogniser is running (nothing can be held back then). */
export function heardGroups(instruments: readonly InstrumentState[] | null, trusted: readonly string[] = []): string[] | undefined {
  if (instruments === null) return undefined;
  const out = new Set<string>(trusted);
  for (const i of instruments) if (i.present === true) for (const g of ROLE_GROUPS_OF[i.id] ?? []) out.add(g);
  return [...out];
}

/** True while speech, singing or a choir is heard; undefined when no recogniser is running. */
export function voiceHeard(instruments: readonly InstrumentState[] | null): boolean | undefined {
  if (instruments === null) return undefined;
  return anyPlaying(instruments, VOICE_ENTRIES) === true;
}
