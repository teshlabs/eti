/**
 * Tone in the words a volunteer already uses. The one-third-octave bands are grouped
 * into five zones; each zone is judged against the middle of the spectrum (Body and Clarity), because the
 * phone's absolute level says nothing about balance.
 *
 * The target shape and the 4 dB tolerance are provisional defaults (a gentle bass lift
 * and a treble roll-off, as in most rooms). They are to be checked against Daniel's
 * ears on real services before anyone relies on them.
 */

export type ZoneName = "Boom" | "Warmth" | "Body" | "Clarity" | "Air";

export interface ZoneDef {
  name: ZoneName;
  fromHz: number;
  toHz: number;
  /** Where the zone should sit relative to the Body and Clarity average, dB. */
  targetDb: number;
  tooMuch: string;
  tooLittle: string;
}

export const ZONES: readonly ZoneDef[] = [
  { name: "Boom", fromHz: 50, toHz: 160, targetDb: 3, tooMuch: "Heavy in the bass", tooLittle: "Thin in the bass" },
  { name: "Warmth", fromHz: 160, toHz: 400, targetDb: 2, tooMuch: "Muddy", tooLittle: "Cold and thin" },
  { name: "Body", fromHz: 400, toHz: 1000, targetDb: 0, tooMuch: "Boxy", tooLittle: "Hollow" },
  { name: "Clarity", fromHz: 1000, toHz: 5000, targetDb: -2, tooMuch: "Harsh", tooLittle: "Dull, words are hard to follow" },
  { name: "Air", fromHz: 5000, toHz: 20000, targetDb: -8, tooMuch: "Hissy", tooLittle: "Dark, no sparkle" },
];

export const TOLERANCE_DB = 4;

export type ZoneStatus = "good" | "high" | "low";

export interface ZoneReading {
  name: ZoneName;
  /** Zone level relative to the Body and Clarity average, dB. */
  relativeDb: number;
  targetDb: number;
  /** Relative level minus target; positive means too much. */
  deviationDb: number;
  status: ZoneStatus;
}

export interface ToneView {
  zones: ZoneReading[];
  /** Plain description of the biggest problem, or null when the balance is fine. */
  summary: string | null;
  worst: ZoneName | null;
}

function energyMeanDb(levels: number[]): number | null {
  const finite = levels.filter((v) => Number.isFinite(v));
  if (finite.length === 0) return null;
  return 10 * Math.log10(finite.reduce((s, v) => s + Math.pow(10, v / 10), 0) / finite.length);
}

/** Judge the balance, or return null when there is not enough sound to judge. */
export function toneView(centres: number[], levelsDb: number[]): ToneView | null {
  const levels = ZONES.map((zone) => {
    const inZone: number[] = [];
    centres.forEach((fc, i) => {
      const level = levelsDb[i];
      // The upper edge belongs to the next zone, so no band is counted twice.
      if (level !== undefined && fc >= zone.fromHz && fc < zone.toHz) inZone.push(level);
    });
    return energyMeanDb(inZone);
  });
  const body = levels[2];
  const clarity = levels[3];
  // Without the middle of the spectrum there is nothing to measure balance against.
  if (body == null || clarity == null) return null;
  // Each anchor is moved to where it would sit on a perfect room before averaging, so a
  // room exactly on target reads as exactly on target.
  const reference = ((body - (ZONES[2] as ZoneDef).targetDb) + (clarity - (ZONES[3] as ZoneDef).targetDb)) / 2;

  const zones: ZoneReading[] = [];
  let worst: { index: number; size: number } | null = null;
  ZONES.forEach((zone, i) => {
    const level = levels[i];
    // A zone with no band energy (for example no highs at all) is as low as it can be.
    const relativeDb = level == null ? -60 : level - reference;
    const deviationDb = relativeDb - zone.targetDb;
    const status: ZoneStatus = deviationDb > TOLERANCE_DB ? "high" : deviationDb < -TOLERANCE_DB ? "low" : "good";
    zones.push({ name: zone.name, relativeDb, targetDb: zone.targetDb, deviationDb, status });
    if (status !== "good" && (worst === null || Math.abs(deviationDb) > worst.size)) worst = { index: i, size: Math.abs(deviationDb) };
  });
  if (worst === null) return { zones, summary: null, worst: null };
  const { index } = worst as { index: number; size: number };
  const def = ZONES[index] as ZoneDef;
  const reading = zones[index] as ZoneReading;
  return { zones, summary: reading.status === "high" ? def.tooMuch : def.tooLittle, worst: def.name };
}

export type KickWord = "No kick yet" | "Soft" | "Punchy";

/** Kick punch: how far the loudest bass hits stand above the steady bass underneath. */
export function kickWord(punchDb: number, kickCount: number): KickWord {
  if (kickCount === 0) return "No kick yet";
  return punchDb >= 6 ? "Punchy" : "Soft";
}
