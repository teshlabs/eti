import { classIndices, groupScore } from "./classes";
import { applyPlatt, type Platt } from "./fusion";
import { emptyFrame, instrumentNode, type FamilyId, type InstrumentDetection, type InstrumentFrame } from "./instruments";

/**
 * Rules from YAMNet's class scores to the church instrument contract. They replace the single
 * 0.2 bar in interim.ts for the new contract (the legacy thirteen groups keep reading interim.ts,
 * because the engine and the training labels index by them).
 *
 * Every threshold here is PROVISIONAL. They were set to favour precision, since a false "the
 * trumpet is playing" misleads a volunteer more than a missed one, and they have not yet been
 * chosen on the validation split of Etí Church Bench (docs/instrument-recognition.md says why:
 * the bench needs audio that cannot be fetched from this build environment). The output says so
 * through `calibrated: false`.
 */

interface Rule {
  id: string;
  classes: readonly string[];
  /** Class score from which the entry is claimed. */
  presentAt: number;
}

/** Instrument-level rules. Each id is an entry of the hierarchy. */
const INSTRUMENT_RULES: readonly Rule[] = [
  { id: "speech", classes: ["Speech", "Conversation", "Narration, monologue"], presentAt: 0.3 },
  { id: "lead-vocal", classes: ["Singing", "Vocal music", "A capella"], presentAt: 0.3 },
  { id: "choir", classes: ["Choir"], presentAt: 0.3 },
  { id: "acoustic-piano", classes: ["Piano"], presentAt: 0.3 },
  { id: "electric-piano", classes: ["Electric piano"], presentAt: 0.3 },
  { id: "organ", classes: ["Organ", "Electronic organ", "Hammond organ"], presentAt: 0.3 },
  { id: "synth-pad", classes: ["Synthesizer"], presentAt: 0.35 },
  { id: "acoustic-guitar", classes: ["Acoustic guitar"], presentAt: 0.3 },
  { id: "electric-guitar", classes: ["Electric guitar"], presentAt: 0.3 },
  { id: "electric-bass", classes: ["Bass guitar"], presentAt: 0.3 },
  { id: "kit", classes: ["Drum kit", "Snare drum", "Bass drum", "Hi-hat", "Cymbal", "Drum roll", "Drum"], presentAt: 0.3 },
  { id: "electronic-kit", classes: ["Drum machine"], presentAt: 0.35 },
  { id: "tambourine", classes: ["Tambourine"], presentAt: 0.35 },
  { id: "maracas", classes: ["Maraca"], presentAt: 0.35 },
  { id: "agogo-cowbell", classes: ["Cowbell"], presentAt: 0.35 },
  { id: "gong", classes: ["Gong"], presentAt: 0.35 },
  { id: "trumpet", classes: ["Trumpet"], presentAt: 0.35 },
  { id: "trombone", classes: ["Trombone"], presentAt: 0.35 },
  { id: "saxophone", classes: ["Saxophone"], presentAt: 0.35 },
  { id: "flute", classes: ["Flute"], presentAt: 0.35 },
  { id: "clarinet", classes: ["Clarinet"], presentAt: 0.35 },
  { id: "violin", classes: ["Violin, fiddle"], presentAt: 0.3 },
  { id: "cello", classes: ["Cello"], presentAt: 0.3 },
  { id: "double-bass", classes: ["Double bass"], presentAt: 0.35 },
  { id: "harmonica", classes: ["Harmonica"], presentAt: 0.35 },
  { id: "accordion", classes: ["Accordion"], presentAt: 0.35 },
  { id: "clapping", classes: ["Clapping", "Applause"], presentAt: 0.3 },
  { id: "crowd", classes: ["Crowd", "Cheering", "Hubbub, speech noise, speech babble"], presentAt: 0.3 },
];

/** Family-level rules: what the model hears when it cannot say which instrument. Used only when no instrument below it is claimed. */
const FAMILY_RULES: readonly (Rule & { family: FamilyId })[] = [
  // Keys is the keyboard player, whatever sound it makes: piano, electric piano, organ, synth or harpsichord.
  { id: "keys", family: "keys", classes: ["Keyboard (musical)", "Synthesizer", "Piano", "Electric piano", "Organ", "Electronic organ", "Hammond organ", "Harpsichord"], presentAt: 0.3 },
  { id: "guitars", family: "guitars", classes: ["Guitar", "Acoustic guitar", "Electric guitar", "Plucked string instrument"], presentAt: 0.3 },
  { id: "drums", family: "drums", classes: ["Drum kit", "Drum", "Snare drum", "Bass drum", "Hi-hat", "Cymbal", "Drum roll", "Drum machine"], presentAt: 0.25 },
  { id: "percussion", family: "percussion", classes: ["Percussion", "Rattle", "Rattle (instrument)", "Timpani", "Mallet percussion", "Tambourine", "Maraca", "Tabla", "Cowbell", "Gong", "Steelpan"], presentAt: 0.3 },
  { id: "horns", family: "horns", classes: ["Brass instrument", "French horn", "Trumpet", "Trombone", "Saxophone"], presentAt: 0.3 },
  { id: "woodwind", family: "woodwind", classes: ["Wind instrument, woodwind instrument", "Flute", "Clarinet"], presentAt: 0.3 },
  { id: "strings", family: "strings", classes: ["Bowed string instrument", "String section", "Violin, fiddle", "Cello", "Double bass"], presentAt: 0.3 },
  { id: "voices", family: "voices", classes: ["Singing", "Choir", "Vocal music", "Speech"], presentAt: 0.3 },
];

/**
 * What Etí Church Bench chose for entries that had enough test material: the class score from which
 * the entry is claimed (picked on the validation split) and the Platt scaling that turns that score
 * into a probability that was right as often as it claimed (fitted on the same split).
 */
export interface EntryCalibration {
  bench: string;
  entries: Record<string, { presentAt: number; platt: Platt }>;
}

/** A score this high is worth saying "not sure" about, never "playing". */
export const NOT_SURE_FROM = 0.12;
/** Two instruments of one family closer than this are not told apart: the family is reported instead. */
export const SIBLING_MARGIN = 0.1;

const prep = <T extends Rule>(rules: readonly T[]) => rules.map((r) => ({ ...r, indices: classIndices(r.classes) }));
const INSTRUMENTS = prep(INSTRUMENT_RULES);
const FAMILIES = prep(FAMILY_RULES);

/**
 * The raw evidence behind each entry for one frame: the loudest class in its group, per entry id, for
 * instrument rules and family rules alike. Etí Church Bench reads this to choose thresholds and fit
 * calibration, so what is measured is exactly what the rules read.
 */
export function entryScores(scores: Float32Array): Record<string, number> {
  const out: Record<string, number> = {};
  for (const r of INSTRUMENTS) out[r.id] = groupScore(scores, r.indices);
  for (const r of FAMILIES) out[r.id] = groupScore(scores, r.indices);
  return out;
}

/** One frame of YAMNet class scores, read as the church instrument contract. */
export function readEntries(scores: Float32Array, timeSeconds: number, calibration?: EntryCalibration): InstrumentFrame {
  const at = (r: Rule): number => calibration?.entries[r.id]?.presentAt ?? r.presentAt;
  const sure = (r: Rule, score: number): { confidence: number; calibrated: boolean } => {
    const c = calibration?.entries[r.id];
    return c ? { confidence: clamp(applyPlatt(score, c.platt)), calibrated: true } : { confidence: clamp(score), calibrated: false };
  };
  const hits = INSTRUMENTS.map((r) => ({ r, node: instrumentNode(r.id), score: groupScore(scores, r.indices) }));
  const playing: InstrumentDetection[] = [];
  const unsure = new Set<FamilyId>();
  const claimedFamilies = new Set<FamilyId>();

  for (const family of new Set(hits.map((h) => h.node?.family))) {
    if (!family) continue;
    const inFamily = hits.filter((h) => h.node?.family === family).sort((a, b) => b.score - a.score);
    const over = inFamily.filter((h) => h.score >= at(h.r));
    const top = over[0];
    if (!top) continue;
    const rival = over[1];
    // Close siblings (a trumpet and a saxophone both at 0.4) cannot be told apart from class scores alone.
    const tied = rival !== undefined && family !== "voices" && top.score - rival.score < SIBLING_MARGIN && sameKind(family);
    if (tied) continue;
    for (const h of over) {
      // Several different families of sound can play at once, and so can several instruments of one family that
      // are clearly apart (piano under an organ); only near-ties are held back above.
      playing.push({ id: h.r.id, depth: "instrument", ...sure(h.r, h.score), levelDb: null });
    }
    claimedFamilies.add(family);
  }

  for (const f of FAMILIES) {
    if (claimedFamilies.has(f.family)) continue;
    const score = groupScore(scores, f.indices);
    if (score >= at(f)) {
      playing.push({ id: f.id, depth: "family", ...sure(f, score), levelDb: null });
      claimedFamilies.add(f.family);
    }
  }
  for (const h of hits) {
    const family = h.node?.family;
    if (family && !claimedFamilies.has(family) && h.score >= NOT_SURE_FROM) unsure.add(family);
  }
  for (const f of FAMILIES) if (!claimedFamilies.has(f.family) && groupScore(scores, f.indices) >= NOT_SURE_FROM) unsure.add(f.family);

  playing.sort((a, b) => b.confidence - a.confidence);
  return { ...emptyFrame(timeSeconds, false), playing, unsure: [...unsure] };
}

/** Families whose members are confusable enough that near-ties collapse to the family. */
function sameKind(family: FamilyId): boolean {
  return family === "horns" || family === "woodwind" || family === "strings" || family === "guitars" || family === "keys" || family === "percussion";
}

const clamp = (n: number): number => Math.max(0, Math.min(1, n));
