import { instrumentNode, type FamilyId, type InstrumentFrame } from "@eti/ml";
import { hasAny, type InputsRecord } from "./setup";

/**
 * Which instrument families the church's Setup says it has. The Hearing panel names only those, so a
 * church without violins is never told it has strings. Strings were the most common thing named that
 * was not playing: on 73 real solo recordings of a singer, a piano, a keyboard, a bass or drums heard
 * through a church, the screen named strings on 11% of them (tools/replay phantom-eval, 20 Dec 2026).
 * Voices and other sounds (a crowd, clapping) are always allowed. A Setup with no band in it at all
 * filters nothing, so a church that has not set up its band still sees everything Etí hears.
 */
const FROM_SETUP: ReadonlyArray<readonly [FamilyId, readonly string[]]> = [
  ["keys", ["keys", "organ"]],
  ["drums", ["kick", "snare", "hihat", "toms", "overheads", "drums-unsplit"]],
  ["percussion", ["talking-drum", "congas", "djembe", "shekere"]],
  ["bass", ["bass-guitar"]],
  ["guitars", ["electric-guitar", "acoustic-guitar"]],
  ["strings", ["violin", "cello"]],
  ["horns", ["trumpet", "saxophone", "trombone"]],
  ["woodwind", ["flute"]],
];
const ALWAYS: readonly FamilyId[] = ["voices", "other"];

/** The families to name, or null when the Setup lists no band and nothing should be filtered. */
export function setupFamilies(setup: InputsRecord): Set<FamilyId> | null {
  const band = FROM_SETUP.filter(([, items]) => hasAny(setup, items)).map(([family]) => family);
  if (band.length === 0) return null;
  return new Set<FamilyId>([...ALWAYS, ...band]);
}

/** The frame with only the families the Setup lists; unchanged when the Setup lists no band. */
export function onlySetupFamilies(frame: InstrumentFrame, setup: InputsRecord): InstrumentFrame {
  const allowed = setupFamilies(setup);
  if (!allowed) return frame;
  const keep = (family: FamilyId | undefined): boolean => family === undefined || allowed.has(family);
  return {
    ...frame,
    playing: frame.playing.filter((d) => keep(instrumentNode(d.id)?.family)),
    unsure: frame.unsure.filter((f) => allowed.has(f)),
  };
}
