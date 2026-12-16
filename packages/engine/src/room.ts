import type { RoomMeasurement } from "@eti/dsp";

/**
 * What the soundcheck learned, boiled down to the few facts the advice engine and the
 * volunteer need. Kept small and plain (numbers and words only) because it is stored
 * with the church and read again every Sunday.
 */

export interface RoomPeak {
  hz: number;
  /** How far the band sits above its neighbours, dB. */
  aboveNeighboursDb: number;
}

export interface RoomSummary {
  rt60Seconds: number | null;
  /** The lowest-pitched build-up in the bass region (50 to 250 Hz), if there is one. */
  bassBuildUp: RoomPeak | null;
  /** Narrow peaks between 800 Hz and 5 kHz where a mic is most likely to ring. */
  ringRisks: RoomPeak[];
  /** Average of 63 to 125 Hz against the middle of the spectrum, dB. */
  bassBalanceDb: number;
  /** Average of 4 to 10 kHz against 250 Hz to 2 kHz, dB. */
  brightnessDb: number;
  reliable: boolean;
  passesHeard: number;
  /** Echo time in each octave, 125 Hz to 4 kHz. Missing in rooms saved before the clarity tile; the speech-range figure is used then. */
  rt60ByOctave?: Array<{ centreHz: number; rt60Seconds: number | null }>;
  /** Full response, kept so later phases can tell where a problem sits against the room. */
  centres: number[];
  levelsDb: number[];
}

const BASS_PEAK_DB = 4;
const RING_PEAK_DB = 4;

function mean(values: number[]): number {
  return values.length === 0 ? 0 : values.reduce((a, b) => a + b, 0) / values.length;
}

function inRange(centres: number[], levels: number[], lo: number, hi: number): number[] {
  return levels.filter((_, i) => (centres[i] as number) >= lo && (centres[i] as number) <= hi);
}

/**
 * Peaks: bands that stand above the average of their neighbours (up to two on each side). The
 * response starts at 63 Hz, where room modes are common, so the lowest bands must be judged
 * with the neighbours they have; skipping them hid every build-up below about 100 Hz.
 */
function findPeaks(centres: number[], levels: number[], lo: number, hi: number, thresholdDb: number): RoomPeak[] {
  const peaks: RoomPeak[] = [];
  for (let i = 0; i < levels.length; i++) {
    const hz = centres[i] as number;
    if (hz < lo || hz > hi) continue;
    const level = levels[i] as number;
    const neighbours = [levels[i - 2], levels[i - 1], levels[i + 1], levels[i + 2]].filter((v): v is number => v !== undefined);
    // Two neighbours are the least that makes "above its surroundings" mean anything.
    if (neighbours.length < 2) continue;
    const above = level - mean(neighbours);
    const before = levels[i - 1] ?? Number.NEGATIVE_INFINITY;
    const after = levels[i + 1] ?? Number.NEGATIVE_INFINITY;
    // A true peak is higher than the band on each side, not just on the way up a slope.
    if (above >= thresholdDb && level > before && level >= after) {
      peaks.push({ hz: Math.round(hz), aboveNeighboursDb: Math.round(above * 10) / 10 });
    }
  }
  return peaks;
}

export function summariseRoom(m: RoomMeasurement): RoomSummary {
  const { centres, levelsDb } = m.response;
  const bassPeaks = findPeaks(centres, levelsDb, 50, 250, BASS_PEAK_DB);
  const ring = findPeaks(centres, levelsDb, 800, 5000, RING_PEAK_DB).sort((a, b) => b.aboveNeighboursDb - a.aboveNeighboursDb);
  return {
    rt60Seconds: m.rt60Seconds === null ? null : Math.round(m.rt60Seconds * 100) / 100,
    bassBuildUp: bassPeaks[0] ?? null,
    ringRisks: ring.slice(0, 3),
    bassBalanceDb: mean(inRange(centres, levelsDb, 63, 125)),
    brightnessDb: mean(inRange(centres, levelsDb, 4000, 10000)) - mean(inRange(centres, levelsDb, 250, 2000)),
    reliable: m.reliable,
    passesHeard: m.passesHeard,
    rt60ByOctave: m.rt60ByOctave.map((o) => ({ centreHz: o.centreHz, rt60Seconds: o.rt60Seconds === null ? null : Math.round(o.rt60Seconds * 100) / 100 })),
    centres,
    levelsDb,
  };
}

export interface RoomFinding {
  id: "echo" | "bass" | "ringing" | "brightness";
  what: string;
  result: string;
  /** True when it needs attention, shown in the accent colour. */
  flag: boolean;
}

function hzWord(hz: number): string {
  return hz >= 1000 ? `${(hz / 1000).toFixed(1).replace(/\.0$/, "")} kHz` : `${hz} Hz`;
}

/** Echo in a hall: speech wants about a second or less; a church with bare walls can run past two. */
export function echoWord(rt60: number): { word: string; flag: boolean } {
  const seconds = `${rt60.toFixed(1)} s`;
  if (rt60 < 0.7) return { word: `Low, ${seconds}`, flag: false };
  if (rt60 <= 1.2) return { word: `Medium, ${seconds}`, flag: false };
  return { word: `High, ${seconds}`, flag: true };
}

/** The findings as shown on the Soundcheck screen, in plain words. Only what was really measured is said. */
export function roomFindings(summary: RoomSummary): RoomFinding[] {
  const out: RoomFinding[] = [];
  if (summary.rt60Seconds !== null) {
    const echo = echoWord(summary.rt60Seconds);
    out.push({ id: "echo", what: "Echo in the hall", result: echo.word, flag: echo.flag });
  }
  if (summary.bassBuildUp) out.push({ id: "bass", what: "Bass build-up", result: `Around ${hzWord(summary.bassBuildUp.hz)}`, flag: true });
  else if (summary.bassBalanceDb > 6) out.push({ id: "bass", what: "Bass", result: "Heavy at the seats", flag: true });
  else out.push({ id: "bass", what: "Bass build-up", result: "None found", flag: false });
  const top = summary.ringRisks[0];
  out.push({ id: "ringing", what: "Ringing risk", result: top ? hzWord(top.hz) : "None found", flag: top !== undefined });
  if (summary.brightnessDb > 5) out.push({ id: "brightness", what: "Top end", result: "Bright", flag: true });
  else if (summary.brightnessDb < -12) out.push({ id: "brightness", what: "Top end", result: "Dull", flag: true });
  return out;
}

/** One sentence saying how far to trust the result. */
export function reliabilityNote(summary: RoomSummary): string {
  if (summary.passesHeard === 0) return "The tone was not heard. Turn the volume up and try again.";
  if (summary.reliable) return `${summary.passesHeard} of ${summary.passesHeard} passes matched. Results are reliable.`;
  if (summary.passesHeard < 2) return "Only one pass was heard, so the results may be off. Try again.";
  return "The passes did not match. Keep the room quiet and the phone still, then try again.";
}
