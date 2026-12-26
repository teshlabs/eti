import { WHOLE_EAR_NODES, partCalls, voiceGapDb, type WholeEarConfig } from "@eti/ml";
import type { CulpritZone, VoiceLevelReading } from "@eti/engine";

/** The level reader's parts as the mixer's roles. "other" is several things at once, so it is never named. */
const PART_ROLE: Readonly<Record<string, string>> = { voice: "main-voice", keys: "keys", guitar: "guitar", bass: "bass", drums: "kit" };

/** The ear's classes that must name a part before it is called too loud. Bass is never named, so the level alone speaks for it. */
const PART_CLASSES: Readonly<Record<string, readonly string[]>> = { keys: ["piano", "synthesizer", "organ"], guitar: ["guitar"], drums: ["drums", "cymbals"] };

const ZONES: Readonly<Record<string, CulpritZone>> = { Warmth: "warmth", Body: "body", Clarity: "clarity" };

/** One reading of the level reader as the engine takes it, or null when the file has no level reader. */
export function levelReading(scores: ArrayLike<number>, levels: ArrayLike<number> | null, config: WholeEarConfig, timeSeconds: number): VoiceLevelReading | null {
  const file = config.levels;
  if (!levels || !file) return null;
  const gapDb = voiceGapDb(levels, file);
  if (gapDb === null) return null;
  const named = (c: string): boolean => {
    const i = config.classes.indexOf(c);
    const t = config.thresholds[c];
    return WHOLE_EAR_NODES[c] !== undefined && i >= 0 && t !== null && t !== undefined && (scores[i] as number) >= t;
  };
  const calls = partCalls(levels, file, (part) => {
    const classes = PART_CLASSES[part];
    return classes ? classes.some(named) : PART_ROLE[part] !== undefined;
  });
  const loudRole = calls?.loud ? PART_ROLE[calls.loud.part] : undefined;
  const culprits: NonNullable<VoiceLevelReading["culprits"]> = {};
  for (const [zone, c] of Object.entries(calls?.culprits ?? {})) {
    const role = PART_ROLE[c.part];
    const key = ZONES[zone];
    if (role && key) culprits[key] = { role, pastShare: c.pastShare };
  }
  return { gapDb, buriedBelowDb: file.voiceBuriedBelowDb, timeSeconds, loud: loudRole && calls?.loud ? { role: loudRole, pastDb: calls.loud.pastDb } : null, culprits };
}
