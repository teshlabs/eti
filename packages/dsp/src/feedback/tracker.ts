import type { SpectralPeak } from "./peaks";

/**
 * Decides whether a tone that keeps showing up is feedback. One frame cannot tell:
 * a held note, a whistle and a ring all look like a sharp peak. What separates them is
 * time. Feedback is a pure line (no overtones) that persists and then grows, because
 * the loop gain is above one and every trip round the loop makes it louder.
 *
 * Per tone, in order:
 *   1. qualify: sharp, standing clear of the spectrum, and no strong harmonics.
 *      A note or chord fails here because of its overtones.
 *   2. persist: qualify for several frames in a row at the same frequency.
 *   3. grow: level climbs along a straight line in dB (exponential in amplitude).
 * A steady pure tone that never grows stays "watching" and is never alarmed on.
 * Once a tone has grown it stays "ringing" while it keeps sounding, because a ring
 * that has reached the limit of the system stops growing and is still a ring.
 */

export type ToneState = "watching" | "ringing";
export type FeedbackStatus = "clear" | "watching" | "ringing";

export interface TrackedTone {
  frequency: number;
  levelDb: number;
  /** Straight-line growth over the recent frames, dB per second. */
  growthDbPerSecond: number;
  /** Seconds since this tone first qualified. */
  ageSeconds: number;
  state: ToneState;
}

export interface FeedbackReport {
  timeSeconds: number;
  status: FeedbackStatus;
  /** Tones being watched or ringing, loudest first. */
  tones: TrackedTone[];
}

export interface FeedbackTrackerOptions {
  /** Seconds between calls to update. */
  frameIntervalSeconds: number;
  /** Bin width of the spectra the peaks came from, in Hz. Sets how far a tone may wander and still be the same tone. */
  binWidthHz: number;
  /** Peak-to-neighbour needed to qualify, dB. Default 20. */
  minPeakToNeighbourDb?: number;
  /** Peak-to-average needed to qualify, dB. Default 12. */
  minPeakToAverageDb?: number;
  /** Peak-to-harmonic needed to qualify, dB. Default 20. */
  minPeakToHarmonicDb?: number;
  /** Seconds a tone must qualify before it is watched. Default 0.2. */
  persistenceSeconds?: number;
  /** Window the growth line is fitted over, seconds. Default 0.4. */
  growthWindowSeconds?: number;
  /** Growth that counts as ringing, dB per second. Default 5. */
  minGrowthDbPerSecond?: number;
  /** How well a straight line must fit the recent levels, 0 to 1. Default 0.6. */
  minFit?: number;
  /** Seconds a tone may go missing before it is forgotten. Default 0.3. A ring emerging from the noise can flicker around the thresholds for a moment. */
  gapSeconds?: number;
}

export interface FeedbackTracker {
  update(peaks: SpectralPeak[]): FeedbackReport;
  reset(): void;
}

interface Track {
  frequency: number;
  levels: number[];
  qualifiedFrames: number;
  missedFrames: number;
  firstFrame: number;
  maxLevel: number;
  state: ToneState;
  growth: number;
}

const MAX_TRACKS = 8;
// A ring that has fallen this far from its loudest is on its way out (a fader came down).
const RINGING_DROP_DB = 10;
// Frames are matched to a tone within this many bins.
const MATCH_BINS = 1.5;

export function createFeedbackTracker(options: FeedbackTrackerOptions): FeedbackTracker {
  const dt = options.frameIntervalSeconds;
  if (!(dt > 0) || !(options.binWidthHz > 0)) throw new RangeError("frameIntervalSeconds and binWidthHz must be positive");
  const minPnpr = options.minPeakToNeighbourDb ?? 20;
  const minPapr = options.minPeakToAverageDb ?? 12;
  const minPhpr = options.minPeakToHarmonicDb ?? 20;
  const persistFrames = Math.max(1, Math.round((options.persistenceSeconds ?? 0.2) / dt));
  const windowFrames = Math.max(3, Math.round((options.growthWindowSeconds ?? 0.4) / dt));
  const minGrowth = options.minGrowthDbPerSecond ?? 5;
  const minFit = options.minFit ?? 0.6;
  const gapFrames = Math.max(1, Math.round((options.gapSeconds ?? 0.3) / dt));
  const matchHz = MATCH_BINS * options.binWidthHz;

  let tracks: Track[] = [];
  let frame = 0;

  /** Least-squares slope (dB per second) and R squared of the last `windowFrames` levels. */
  function fit(levels: number[]): { slope: number; r2: number } {
    const n = Math.min(levels.length, windowFrames);
    if (n < windowFrames) return { slope: 0, r2: 0 };
    const ys = levels.slice(levels.length - n);
    const meanX = (n - 1) / 2;
    let meanY = 0;
    for (const y of ys) meanY += y;
    meanY /= n;
    let sxy = 0;
    let sxx = 0;
    let syy = 0;
    for (let i = 0; i < n; i++) {
      const dx = i - meanX;
      const dy = (ys[i] as number) - meanY;
      sxy += dx * dy;
      sxx += dx * dx;
      syy += dy * dy;
    }
    const slope = sxy / sxx / dt;
    const r2 = syy > 1e-12 ? (sxy * sxy) / (sxx * syy) : 0;
    return { slope, r2 };
  }

  return {
    update(peaks) {
      frame++;
      const qualifying = peaks.filter(
        (p) => p.peakToNeighbourDb >= minPnpr && p.peakToAverageDb >= minPapr && p.peakToHarmonicDb >= minPhpr,
      );

      const matched = new Set<Track>();
      for (const peak of qualifying) {
        let best: Track | undefined;
        let bestDistance = matchHz;
        for (const t of tracks) {
          const d = Math.abs(t.frequency - peak.frequency);
          if (!matched.has(t) && d <= bestDistance) {
            best = t;
            bestDistance = d;
          }
        }
        if (best) {
          matched.add(best);
          // Follow slow drift but keep the tone's identity stable.
          best.frequency += 0.3 * (peak.frequency - best.frequency);
          best.levels.push(peak.levelDb);
          if (best.levels.length > windowFrames * 4) best.levels.shift();
          best.qualifiedFrames++;
          best.missedFrames = 0;
          best.maxLevel = Math.max(best.maxLevel, peak.levelDb);
        } else if (tracks.length < MAX_TRACKS) {
          const t: Track = {
            frequency: peak.frequency,
            levels: [peak.levelDb],
            qualifiedFrames: 1,
            missedFrames: 0,
            firstFrame: frame,
            maxLevel: peak.levelDb,
            state: "watching",
            growth: 0,
          };
          tracks.push(t);
          matched.add(t);
        }
      }

      for (const t of tracks) if (!matched.has(t)) t.missedFrames++;
      tracks = tracks.filter((t) => t.missedFrames <= gapFrames);

      const tones: TrackedTone[] = [];
      for (const t of tracks) {
        if (t.qualifiedFrames < persistFrames) continue;
        const { slope, r2 } = fit(t.levels);
        t.growth = slope;
        const level = t.levels[t.levels.length - 1] as number;
        if (t.state === "watching" && slope >= minGrowth && r2 >= minFit) t.state = "ringing";
        else if (t.state === "ringing" && level < t.maxLevel - RINGING_DROP_DB) {
          t.state = "watching";
          t.maxLevel = level;
        }
        tones.push({
          frequency: t.frequency,
          levelDb: level,
          growthDbPerSecond: t.growth,
          ageSeconds: (frame - t.firstFrame) * dt,
          state: t.state,
        });
      }
      tones.sort((a, b) => b.levelDb - a.levelDb);
      const status: FeedbackStatus = tones.some((t) => t.state === "ringing")
        ? "ringing"
        : tones.length > 0
          ? "watching"
          : "clear";
      return { timeSeconds: frame * dt, status, tones };
    },
    reset() {
      tracks = [];
      frame = 0;
    },
  };
}
