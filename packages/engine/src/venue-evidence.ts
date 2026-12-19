import { instrumentNode, type FamilyId, type InstrumentDetection, type InstrumentFrame } from "@eti/ml";
import type { BalanceReading } from "./balance";
import type { BalanceGroup } from "./targets";

/**
 * Venue evidence from the line check. "Teach Etí your band" records each input through this PA in
 * this room; the balance estimate fits those shapes to what the phone hears now. When the recogniser
 * is not sure about a family but a taught input of that family stands clearly in the fitted mix,
 * the venue's own recording settles it at family depth, never deeper.
 *
 * It only ever answers a family the recogniser left as "not sure", so it cannot take back or change
 * anything the recogniser said. Etí Church Bench has no line checks, so this is not measured there.
 */

const GROUP_FAMILY: Record<BalanceGroup, FamilyId> = {
  "main-voice": "voices",
  backing: "voices",
  choir: "voices",
  keys: "keys",
  organ: "keys",
  kit: "drums",
  bass: "bass",
  guitar: "guitars",
  violin: "strings",
  horns: "horns",
  perc: "percussion",
  talking: "percussion",
};

/** A taught input this far under the reference or closer is clearly in the mix, not a fitting residue. */
export const VENUE_PRESENT_DB = -12;

export function withVenueEvidence(frame: InstrumentFrame, reading: BalanceReading | null): InstrumentFrame {
  if (!reading || !reading.trusted || frame.unknown || frame.unsure.length === 0) return frame;
  const settled = new Set<FamilyId>();
  for (const [group, db] of Object.entries(reading.relativeDb) as Array<[BalanceGroup, number | undefined]>) {
    const family = GROUP_FAMILY[group];
    if (db !== undefined && db >= VENUE_PRESENT_DB && frame.unsure.includes(family)) settled.add(family);
  }
  if (settled.size === 0) return frame;
  const claims: InstrumentDetection[] = [...settled].map((family) => ({
    id: family,
    depth: instrumentNode(family)?.depth ?? "family",
    confidence: reading.confidence,
    levelDb: null,
    calibrated: false,
  }));
  // The frame keeps its own order (the steady list holds parts in place); the venue's own claims follow it.
  const playing = [...frame.playing, ...[...claims].sort((a, b) => b.confidence - a.confidence)];
  return { ...frame, playing, unsure: frame.unsure.filter((f) => !settled.has(f)) };
}
