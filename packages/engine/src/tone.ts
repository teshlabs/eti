import type { Moment } from "@eti/ml";

/**
 * Tone in the words a volunteer already uses. The one-third-octave bands are grouped
 * into five zones; each zone is judged against the middle of the spectrum (Body and Clarity), because the
 * phone's absolute level says nothing about balance.
 *
 * The target shape depends on the moment. For music it is a gentle bass lift and a treble roll-off, close
 * to the average of commercial recordings (about 5 dB per octave of spectrum density falling from 100 Hz to
 * 4 kHz, steeper above: Pestana, Ma, Reiss, Barbosa and Black, AES 135, 2013). Speech has far less bass and
 * treble than music, so for speaking and prayer it is the long-term average speech spectrum (Byrne et al.
 * 1994, 1/3-octave values for men and women together, summed into the same zones): with the music shape a
 * natural voice read 8 dB too dull. The music shape and the 4 dB tolerance are still to be checked against
 * Daniel's ears on real services.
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

/**
 * How much less deep bass (the Boom zone) a phone hears than a listener in the same seat. Phone microphones cut
 * under 60 to 200 Hz depending on the model. Measured on 720 versions of 72 real songs (MUSDB18, measuring only)
 * with the sub and bass moved, through a PA, measured church rooms and phones of every low cut: the median gap
 * between the seat and the phone on half the songs (training/scripts/lowend_check.py). With it the phone's
 * "too thin" calls were 91% right on the other half. Without it nearly every good room read thin.
 */
export const PHONE_BASS_LOSS_DB = 6.85;

/**
 * The speech shape, from Byrne et al. 1994 Table II (combined): Boom 63 to 125 Hz, Warmth 160 to 315,
 * Body 400 to 800, Clarity 1 to 4 kHz, Air 5 to 16 kHz, each as total band energy against Body.
 * A voice has little deep bass to lose (a woman's has 15 dB less than a man's there), so Boom is never
 * called too low for speech: only too much counts.
 */
const SPEECH_TARGETS: Readonly<Record<ZoneName, number>> = { Boom: -7, Warmth: -1.5, Body: 0, Clarity: -10, Air: -18 };

/** The zones and their targets for a moment; the music shape when the moment is not known. */
export function zoneTargets(moment: Moment | null): readonly ZoneDef[] {
  if (moment !== "speaking" && moment !== "prayer") return ZONES;
  return ZONES.map((z) => ({ ...z, targetDb: SPEECH_TARGETS[z.name] }));
}

/** Zones that are never called too low in a moment, because the sound has nothing there to lose. */
function lowNeverCalled(moment: Moment | null, zone: ZoneName): boolean {
  return (moment === "speaking" || moment === "prayer") && zone === "Boom";
}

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
export function toneView(centres: number[], levelsDb: number[], moment: Moment | null = null): ToneView | null {
  const defs = zoneTargets(moment);
  const levels = defs.map((zone) => {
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
  const reference = ((body - (defs[2] as ZoneDef).targetDb) + (clarity - (defs[3] as ZoneDef).targetDb)) / 2;

  const zones: ZoneReading[] = [];
  let worst: { index: number; size: number } | null = null;
  defs.forEach((zone, i) => {
    const level = levels[i];
    // A zone with no band energy (for example no highs at all) is as low as it can be. The bass is read as the
    // seat hears it, not as the phone's own small microphone does.
    const relativeDb = level == null ? -60 : level - reference + (zone.name === "Boom" ? PHONE_BASS_LOSS_DB : 0);
    const deviationDb = relativeDb - zone.targetDb;
    const status: ZoneStatus = deviationDb > TOLERANCE_DB ? "high" : deviationDb < -TOLERANCE_DB && !lowNeverCalled(moment, zone.name) ? "low" : "good";
    zones.push({ name: zone.name, relativeDb, targetDb: zone.targetDb, deviationDb, status });
    if (status !== "good" && (worst === null || Math.abs(deviationDb) > worst.size)) worst = { index: i, size: Math.abs(deviationDb) };
  });
  if (worst === null) return { zones, summary: null, worst: null };
  const { index } = worst as { index: number; size: number };
  const def = defs[index] as ZoneDef;
  const reading = zones[index] as ZoneReading;
  return { zones, summary: reading.status === "high" ? def.tooMuch : def.tooLittle, worst: def.name };
}

export type KickWord = "No kick yet" | "Soft" | "Punchy";

/** Kick punch: how far the loudest bass hits stand above the steady bass underneath. */
export function kickWord(punchDb: number, kickCount: number): KickWord {
  if (kickCount === 0) return "No kick yet";
  return punchDb >= 6 ? "Punchy" : "Soft";
}
