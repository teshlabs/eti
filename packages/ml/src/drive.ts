import { classIndices } from "./classes";

/**
 * How driving the music is, 0 (mellow) to 1 (driving), for telling praise from worship. Praise in an
 * African church is the full band pushing (drums, bass, guitars, hi-hat, bell); worship is keys, voices and
 * a soft pad with the drums low or out (Daniel, 19 Dec 2026). Tempo and drum strikes did not tell them
 * apart through a phone: on 143 real songs (FMA, Echo Nest energy and danceability) the old rule called
 * 93% to 97% of calm songs praise. YAMNet's own music-mood classes do: the log ratio of Exciting and Dance
 * music to Tender music and Lullaby, averaged over seconds, separated them best of everything measured,
 * on songs held out from the fit (tools/replay moment-eval, as recorded, from a small speaker and through
 * a church): driving songs read driving 77% to 100%, calm ones 11% to 18%.
 */

const UP = classIndices(["Exciting music", "Dance music"]);
const DOWN = classIndices(["Tender music", "Lullaby"]);
/**
 * The ratio at which the music reads as much driving as mellow. The fit on whole clips put it at -0.35;
 * heard live, half a second at a time through the moment tracker, that let driving songs through a
 * speaker read praise only about half the time, so it sits a little lower, where the clip fit still
 * kept calm songs at about one in five.
 */
export const DRIVE_CENTRE = -0.6;
/** How quickly the answer moves from mellow to driving around the centre, per natural-log unit. */
const DRIVE_SLOPE = 2;
/** Keeps a ratio finite when a mood class reads nothing, the same floor the fit used. */
const FLOOR = 1e-3;

export interface DriveTracker {
  /** Feed one frame of YAMNet scores; returns how driving the last several seconds sound, 0 to 1. */
  push(timeSeconds: number, scores: Float32Array): number;
  reset(): void;
}

export function createDriveTracker(timeConstantSeconds = 6): DriveTracker {
  let up = 0;
  let down = 0;
  let last: number | null = null;
  return {
    push(t, scores) {
      let u = 0;
      let d = 0;
      for (const i of UP) u += scores[i] as number;
      for (const i of DOWN) d += scores[i] as number;
      // The fit averaged the scores over a clip; a running average over seconds is the same idea live.
      const alpha = last === null ? 1 : 1 - Math.exp(-Math.max(0, t - last) / timeConstantSeconds);
      up += alpha * (u - up);
      down += alpha * (d - down);
      last = t;
      return driveFromMoods(up, down);
    },
    reset() {
      up = 0;
      down = 0;
      last = null;
    },
  };
}

/** The drive from averaged mood scores: driving classes over mellow ones, on a logistic curve. */
export function driveFromMoods(drivingScore: number, mellowScore: number): number {
  const ratio = Math.log(drivingScore + FLOOR) - Math.log(mellowScore + FLOOR);
  return 1 / (1 + Math.exp(-DRIVE_SLOPE * (ratio - DRIVE_CENTRE)));
}
