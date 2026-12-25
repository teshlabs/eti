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
  /**
   * A watched tone climbing as a ring climbs, at one steady pitch and without slowing, but not yet far
   * enough to call ringing: 1.5 dB over the 0.4 s growth window (about 4 dB/s). The early warning.
   */
  building?: boolean;
  /** For a ringing tone, whether it was called on one straight climb since it was first seen (a fast ring). */
  fastRing?: boolean;
  /** How much the pitch has wandered about its trend over the last 0.5 s, Hz. A loop's pitch holds; vibrato wobbles. */
  pitchWanderHz?: number;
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
  /**
   * Growth must hold through the window, not come from one jump: each half of the window must climb at
   * least half the needed rate, and the second half at least half as fast as the first. A note's attack,
   * or reverberation filling in after it, rises fast and then levels off; a ring keeps climbing every
   * trip round the loop. Default true.
   */
  sustainedGrowth?: boolean;
  /**
   * Level a tone must gain over the growth window, dB, besides the growth rate. A held note through a
   * room wobbles a dB or two as its vibrato beats with the echoes, which over 0.4 s reads as 5 dB/s; a
   * ring keeps climbing. Default 5.
   */
  minRiseDb?: number;
  /** A longer window that catches a slow ring, seconds; over it the rise needed is 3.5 dB (5 dB/s). Default 0.7. */
  slowWindowSeconds?: number;
  /**
   * How far the pitch may wobble about its trend over the window, in bins (standard deviation), and still
   * count as one ringing line. A loop rings at one pitch, held to a fraction of a hertz; a player's or
   * singer's vibrato moves it by several. Slow drift is taken out first. Default 0.35 (2 Hz at 48 kHz
   * with 8192 bins).
   */
  maxWanderBins?: number;
}

export interface FeedbackTracker {
  update(peaks: SpectralPeak[]): FeedbackReport;
  reset(): void;
}

interface Track {
  frequency: number;
  levels: number[];
  /** The pitch of each frame in `levels`, as measured, before the smoothing that keeps the identity. */
  pitches: number[];
  qualifiedFrames: number;
  missedFrames: number;
  firstFrame: number;
  maxLevel: number;
  state: ToneState;
  growth: number;
  fastRing: boolean;
}

const MAX_TRACKS = 8;
// A ring that has fallen this far from its loudest is on its way out (a fader came down).
const RINGING_DROP_DB = 10;
// Frames are matched to a tone within this many bins.
const MATCH_BINS = 1.5;
// A track that has climbed this far in a straight line since it was first seen is ringing, even before a whole growth window.
const QUICK_NET_RISE_DB = 12;
// Rise over the growth window (0.4 s) that warns a ring may be starting: under a third of what calls it ringing.
const BUILDING_RISE_DB = 1.5;


/** The tracker's default bars a peak must clear, shared with the peak finder so it skips work on peaks that cannot pass. */
export const DEFAULT_MIN_PEAK_TO_NEIGHBOUR_DB = 20;
export const DEFAULT_MIN_PEAK_TO_AVERAGE_DB = 12;

export function createFeedbackTracker(options: FeedbackTrackerOptions): FeedbackTracker {
  const dt = options.frameIntervalSeconds;
  if (!(dt > 0) || !(options.binWidthHz > 0)) throw new RangeError("frameIntervalSeconds and binWidthHz must be positive");
  const minPnpr = options.minPeakToNeighbourDb ?? DEFAULT_MIN_PEAK_TO_NEIGHBOUR_DB;
  const minPapr = options.minPeakToAverageDb ?? DEFAULT_MIN_PEAK_TO_AVERAGE_DB;
  const minPhpr = options.minPeakToHarmonicDb ?? 20;
  const persistFrames = Math.max(1, Math.round((options.persistenceSeconds ?? 0.2) / dt));
  const windowFrames = Math.max(3, Math.round((options.growthWindowSeconds ?? 0.4) / dt));
  const minGrowth = options.minGrowthDbPerSecond ?? 5;
  const minFit = options.minFit ?? 0.6;
  const gapFrames = Math.max(1, Math.round((options.gapSeconds ?? 0.3) / dt));
  const matchHz = MATCH_BINS * options.binWidthHz;
  const sustained = options.sustainedGrowth ?? true;
  const minRise = options.minRiseDb ?? 5;
  const slowFrames = Math.max(windowFrames, Math.round((options.slowWindowSeconds ?? 0.7) / dt));
  const quickFrames = Math.max(4, Math.round(0.15 / dt));

  const maxWanderHz = (options.maxWanderBins ?? 0.35) * options.binWidthHz;
  // A ring's pitch moves only as the room warms or a singer walks: well under a bin across a window.
  const maxDriftHz = options.binWidthHz;

  let tracks: Track[] = [];
  let frame = 0;

  /** Least-squares slope (dB per second) and R squared of the last `windowFrames` levels. */
  function fit(levels: number[], frames = windowFrames): { slope: number; r2: number } {
    const n = Math.min(levels.length, frames);
    if (n < frames) return { slope: 0, r2: 0 };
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

  /**
   * Whether the last `frames` levels show a ring: a straight climb of at least `minRise` dB at the needed
   * rate, held through the window (each half carries at least a third of the rise, so one jump at the
   * start, a note's attack or a room filling in after it, is not enough) and at one steady pitch.
   */
  function grows(t: Track, frames: number, needRise = minRise, skip = persistFrames, needSlope = minGrowth): boolean {
    // The first frames of a track are its onset, which for a note is its attack; growth is judged after.
    const usable = Math.min(t.levels.length, t.qualifiedFrames - skip);
    if (usable < frames) return false;
    const recent = t.levels.slice(-frames);
    const { slope, r2 } = fit(recent, frames);
    const rise = slope * frames * dt;
    if (slope < needSlope || r2 < minFit || rise < needRise) return false;
    if (sustained) {
      const half = Math.floor(frames / 2);
      const first = fit(recent.slice(0, half), half).slope * half * dt;
      const second = fit(recent.slice(frames - half), half).slope * half * dt;
      if (first < rise / 3 || second < rise / 3) return false;
      // A loop's growth holds or speeds up while the gain stays or rises. A tone filling a reverberant room,
      // or the analysis window filling with a new tone, climbs fast and then slows, so a second half under
      // two thirds of the first is an onset, not a ring (a steady test tone in a 2.6 s room, feedback bench).
      if (second < (2 / 3) * first) return false;
    }
    const pitches = t.pitches.slice(-frames);
    return wander(pitches) <= maxWanderHz && Math.abs(drift(pitches)) <= maxDriftHz;
  }

  /**
   * A fast ring that reaches the system's limit before a whole window has passed: its whole track so far,
   * from the moment it was first seen, is one straight climb of at least 12 dB that does not slow down.
   * A note's attack climbs and then levels off, so it fails the same test (a flute-like note did not ring
   * here; the 0.4 s window alone missed a 40 dB/s ring that hit the limit 0.6 s in).
   */
  function climbsSinceStart(t: Track): boolean {
    const n = Math.min(t.levels.length, t.qualifiedFrames);
    if (n < quickFrames * 2 || n !== t.qualifiedFrames) return false;
    const all = t.levels.slice(-n);
    const { slope, r2 } = fit(all, n);
    if (slope * n * dt < QUICK_NET_RISE_DB || r2 < 0.9) return false;
    const half = Math.floor(n / 2);
    const first = fit(all.slice(0, half), half).slope;
    const second = fit(all.slice(n - half), half).slope;
    if (!(second >= (2 / 3) * first && first > 0)) return false;
    const pitches = t.pitches.slice(-n);
    return wander(pitches) <= maxWanderHz && Math.abs(drift(pitches)) <= maxDriftHz;
  }

  /** How far the pitch's straight-line trend moves across the window, Hz. A loop's pitch holds; a voice glides. */
  function drift(pitches: number[]): number {
    const n = pitches.length;
    if (n < 3) return 0;
    const meanX = (n - 1) / 2;
    const meanY = pitches.reduce((a, b) => a + b, 0) / n;
    let sxy = 0;
    let sxx = 0;
    for (let i = 0; i < n; i++) {
      sxy += (i - meanX) * ((pitches[i] as number) - meanY);
      sxx += (i - meanX) ** 2;
    }
    return (sxy / sxx) * (n - 1);
  }

  /** Standard deviation of the pitch about its straight-line trend over the window, Hz. */
  function wander(pitches: number[]): number {
    const ys = pitches;
    const n = ys.length;
    if (n < 3) return 0;
    const meanX = (n - 1) / 2;
    const meanY = ys.reduce((a, b) => a + b, 0) / n;
    let sxy = 0;
    let sxx = 0;
    for (let i = 0; i < n; i++) {
      sxy += (i - meanX) * ((ys[i] as number) - meanY);
      sxx += (i - meanX) ** 2;
    }
    const b = sxy / sxx;
    let ss = 0;
    for (let i = 0; i < n; i++) ss += ((ys[i] as number) - meanY - b * (i - meanX)) ** 2;
    return Math.sqrt(ss / n);
  }

  return {
    update(peaks) {
      frame++;
      const qualifying = peaks.filter(
        (p) =>
          p.peakToNeighbourDb >= minPnpr &&
          p.peakToAverageDb >= minPapr &&
          p.peakToHarmonicDb >= minPhpr,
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
          best.pitches.push(peak.frequency);
          if (best.levels.length > Math.max(windowFrames * 4, slowFrames + persistFrames)) {
            best.levels.shift();
            best.pitches.shift();
          }
          best.qualifiedFrames++;
          best.missedFrames = 0;
          best.maxLevel = Math.max(best.maxLevel, peak.levelDb);
        } else if (tracks.length < MAX_TRACKS) {
          const t: Track = {
            frequency: peak.frequency,
            levels: [peak.levelDb],
            pitches: [peak.frequency],
            qualifiedFrames: 1,
            missedFrames: 0,
            firstFrame: frame,
            maxLevel: peak.levelDb,
            state: "watching",
            growth: 0,
            fastRing: false,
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
        const { slope } = fit(t.levels);
        t.growth = slope;
        const level = t.levels[t.levels.length - 1] as number;
        if (t.state === "watching") {
          const fast = climbsSinceStart(t);
          if (fast || grows(t, windowFrames) || grows(t, slowFrames, 3.5)) {
            t.state = "ringing";
            t.fastRing = fast;
          }
        }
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
          building: t.state === "watching" && grows(t, windowFrames, BUILDING_RISE_DB, persistFrames, BUILDING_RISE_DB / (windowFrames * dt)),
          ...(t.state === "ringing" ? { fastRing: t.fastRing, pitchWanderHz: wander(t.pitches.slice(-Math.round(0.5 / dt))) } : {}),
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
