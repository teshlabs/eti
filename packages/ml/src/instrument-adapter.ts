import { atDepth, emptyFrame, type FamilyId, type InstrumentDetection, type InstrumentFrame } from "./instruments";
import type { Instrument, InstrumentReading } from "./interim";

/**
 * Keeps today's recogniser working behind the contract. Each legacy group maps to the hierarchy
 * entry it stands for, at the depth the rules can actually claim. Groups the rules cannot tell
 * apart (horns, percussion) are reported as their family, never as a guessed instrument.
 */
const LEGACY: Record<Exclude<Instrument, "talking">, { id: string; family: FamilyId }> = {
  speech: { id: "speech", family: "voices" },
  singing: { id: "lead-vocal", family: "voices" },
  choir: { id: "choir", family: "voices" },
  keys: { id: "keys", family: "keys" },
  piano: { id: "acoustic-piano", family: "keys" },
  organ: { id: "organ", family: "keys" },
  kit: { id: "kit", family: "drums" },
  perc: { id: "percussion", family: "percussion" },
  bass: { id: "electric-bass", family: "bass" },
  guitar: { id: "guitars", family: "guitars" },
  violin: { id: "violin", family: "strings" },
  horns: { id: "horns", family: "horns" },
};

/** Family-level groups from the interim rules: not enough evidence to name an instrument. */
const FAMILY_ONLY = new Set(["keys", "perc", "guitar", "horns"]);

export function frameFromReadings(timeSeconds: number, readings: readonly InstrumentReading[]): InstrumentFrame {
  if (readings.length === 0) return emptyFrame(timeSeconds);
  const playing: InstrumentDetection[] = [];
  const unsure = new Set<FamilyId>();
  for (const r of readings) {
    if (r.id === "talking") continue;
    const map = LEGACY[r.id];
    if (r.present === null) continue;
    if (r.present) {
      const base: InstrumentDetection = { id: map.id, depth: map.id === map.family ? "family" : "instrument", confidence: Math.min(1, Math.max(0, r.score)), levelDb: null, calibrated: false };
      playing.push(FAMILY_ONLY.has(r.id) ? atDepth(base, "family") : base);
    } else if (r.score >= 0.1) {
      unsure.add(map.family);
    }
  }
  // Two legacy groups can land on one family entry; keep the more confident.
  const best = new Map<string, InstrumentDetection>();
  for (const d of playing) {
    const prior = best.get(d.id);
    if (!prior || prior.confidence < d.confidence) best.set(d.id, d);
  }
  const claimed = new Set([...best.values()].map((d) => d.id));
  const stillUnsure = [...unsure].filter((f) => !claimed.has(f));
  return { timeSeconds, playing: [...best.values()], unsure: stillUnsure, unknown: false };
}
