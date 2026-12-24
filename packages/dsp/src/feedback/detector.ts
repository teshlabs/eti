import { createSpectrumAnalyser } from "../spectrum";
import { createEarlyWarning, type EarlyWarningOptions } from "./early";
import { findPeaks, type PeakOptions } from "./peaks";
import { createRiseWatcher } from "./rise";
import {
  DEFAULT_MIN_PEAK_TO_AVERAGE_DB,
  DEFAULT_MIN_PEAK_TO_NEIGHBOUR_DB,
  createFeedbackTracker,
  type FeedbackReport,
  type FeedbackTrackerOptions,
} from "./tracker";

export interface FeedbackDetectorOptions {
  sampleRate: number;
  /** Analysis window. 8192 at 48 kHz gives 5.9 Hz bins, fine enough to see a single ringing line. */
  fftSize: number;
  /** A new reading every this many samples. 960 is 20 ms at 48 kHz. */
  hopSize: number;
  peaks?: Omit<PeakOptions, "sampleRate">;
  tracker?: Partial<Omit<FeedbackTrackerOptions, "frameIntervalSeconds" | "binWidthHz">>;
  /** The early warning (early.ts): a loop getting close to ringing, before it rings. Off unless given. */
  early?: Partial<Omit<EarlyWarningOptions, "sampleRate" | "fftSize" | "frameIntervalSeconds">> | true;
  /**
   * Rings found by how they grow (rise.ts): a pitch that climbs in a straight line rings, usually before the
   * tracker calls it. With "gate", a tone the tracker calls ringing also counts only once the rise watcher
   * has seen it climb, or the tracker saw it climb in one straight line from the moment it appeared, or it has held
   * RISE_HOLD_SECONDS; that stops held flute notes being called, but a very fast ring waits for the hold
   * instead of being called within a second. Off unless given.
   */
  rise?: true | "gate";
}

/**
 * A ring the rise watcher never saw climb (one already loud and steady before Etí listened) still counts once
 * the tracker has held it this long. On the bench the tracker called held flute notes ringing for up to 8.5 s in
 * a 40 s loop, so 2 s let every one through; a real ring goes on until someone acts.
 */
export const RISE_HOLD_SECONDS = 10;
/**
 * How still a fast ring's pitch must hold over 0.5 s to go through at once, Hz about its trend. On 198 held-out
 * bench loops, rings the tracker called this way wandered 0.11 Hz at most and held flute notes (10 cents of
 * vibrato) 1.7 Hz at least.
 */
export const FAST_RING_WANDER_HZ = 0.5;
// A confirmed pitch stays confirmed this long, so a ring that has stopped climbing (a limiter caught it) stays called.
const CONFIRMED_SECONDS = 30;

/** Samples in, feedback reports out: the whole feedback chain from raw audio. */
export interface FeedbackDetector {
  /** Feed mono samples. Returns one report per hop completed by this block, usually zero or one. */
  push(block: Float32Array): FeedbackReport[];
  reset(): void;
}

export function createFeedbackDetector(options: FeedbackDetectorOptions): FeedbackDetector {
  const { sampleRate, fftSize, hopSize } = options;
  if (!Number.isInteger(hopSize) || hopSize <= 0 || hopSize > fftSize) {
    throw new RangeError("hopSize must be a whole number from 1 to fftSize");
  }
  const spectrum = createSpectrumAnalyser(fftSize);
  const tracker = createFeedbackTracker({
    ...options.tracker,
    frameIntervalSeconds: hopSize / sampleRate,
    binWidthHz: sampleRate / fftSize,
  });
  // The tracker drops any peak under these bars before it reads the harmonic figure, so the peak finder
  // need not measure it there; the tracker's answers are unchanged.
  const peakOptions: PeakOptions = {
    ...options.peaks,
    sampleRate,
    harmonicsOnlyAbove: {
      neighbourDb: options.tracker?.minPeakToNeighbourDb ?? DEFAULT_MIN_PEAK_TO_NEIGHBOUR_DB,
      averageDb: options.tracker?.minPeakToAverageDb ?? DEFAULT_MIN_PEAK_TO_AVERAGE_DB,
    },
  };
  const early = options.early
    ? createEarlyWarning({ ...(options.early === true ? {} : options.early), sampleRate, fftSize, frameIntervalSeconds: hopSize / sampleRate })
    : null;
  const rise = options.rise ? createRiseWatcher({ sampleRate }) : null;
  const binHz = sampleRate / fftSize;
  // Pitches the rise watcher confirmed, with when; and since when the tracker has called each pitch ringing.
  let confirmed: { frequency: number; at: number; levelDb: number; slope: number }[] = [];
  let ringingSince: { frequency: number; since: number; fast: boolean }[] = [];
  let clock = 0;
  const near = (a: number, b: number): boolean => Math.abs(a - b) <= Math.max(3 * binHz, b * 0.01);
  const ring = new Float32Array(fftSize);
  const frame = new Float32Array(fftSize);
  let write = 0;
  let filled = 0;
  let sinceReading = 0;

  function confirmRings(report: FeedbackReport, gate: boolean): void {
    confirmed = confirmed.filter((c) => clock - c.at <= CONFIRMED_SECONDS);
    ringingSince = ringingSince.filter((r) => report.tones.some((t) => t.state === "ringing" && near(t.frequency, r.frequency)));
    for (const t of report.tones) {
      if (t.state !== "ringing") continue;
      let held = ringingSince.find((r) => near(t.frequency, r.frequency));
      // Whether it is a fast ring is judged once, when it is first called: later in a note the pitch can settle.
      if (!held) ringingSince.push((held = { frequency: t.frequency, since: clock, fast: t.fastRing === true && (t.pitchWanderHz ?? Infinity) <= FAST_RING_WANDER_HZ }));
      // A ring the tracker saw climb in one straight line from the moment it appeared is too fast for the rise
      // watcher's two-second fit, so it is let through when its pitch also holds still: a note's attack can pass
      // the climb test, but its vibrato does not pass this one.
      const ok = !gate || held.fast || confirmed.some((c) => near(t.frequency, c.frequency)) || clock - held.since >= RISE_HOLD_SECONDS;
      if (!ok) t.state = "watching";
    }
    // A climb the rise watcher confirmed rings even where the tracker is not following it yet.
    for (const c of confirmed) {
      if (clock - c.at > 1 || report.tones.some((t) => near(t.frequency, c.frequency))) continue;
      report.tones.unshift({ frequency: c.frequency, levelDb: c.levelDb, growthDbPerSecond: c.slope, ageSeconds: clock - c.at, state: "ringing" });
    }
    const anyRinging = report.tones.some((t) => t.state === "ringing");
    report.status = anyRinging ? "ringing" : report.tones.length > 0 ? "watching" : "clear";
  }

  return {
    push(block) {
      const reports: FeedbackReport[] = [];
      if (rise) {
        const alarm = rise.push(block);
        if (alarm) {
          const known = confirmed.find((c) => near(c.frequency, alarm.frequency));
          if (known) known.at = clock;
          else confirmed.push({ frequency: alarm.frequency, at: clock, levelDb: alarm.levelDb, slope: alarm.slopeDbPerSecond });
        }
      }
      for (let i = 0; i < block.length; i++) {
        ring[write] = block[i] as number;
        write = (write + 1) % fftSize;
        if (filled < fftSize) filled++;
        sinceReading++;
        if (filled === fftSize && sinceReading >= hopSize) {
          sinceReading = 0;
          frame.set(ring.subarray(write), 0);
          frame.set(ring.subarray(0, write), fftSize - write);
          const power = spectrum.analyse(frame);
          const peaks = findPeaks(power, peakOptions);
          const report = tracker.update(peaks);
          const warning = early?.update(power) ?? null;
          // A loop close to ringing is shown as a building tone, unless the tracker already follows that pitch.
          if (warning && !report.tones.some((t) => Math.abs(t.frequency - warning.frequency) < 2 * (sampleRate / fftSize))) {
            report.tones.push({ frequency: warning.frequency, levelDb: warning.heightDb, growthDbPerSecond: warning.climbDbPerSecond, ageSeconds: 0, state: "watching", building: true });
            if (report.status === "clear") report.status = "watching";
          }
          clock += hopSize / sampleRate;
          if (rise) confirmRings(report, options.rise === "gate");
          reports.push(report);
        }
      }
      return reports;
    },
    reset() {
      rise?.reset();
      confirmed = [];
      ringingSince = [];
      clock = 0;
      ring.fill(0);
      write = 0;
      filled = 0;
      sinceReading = 0;
      tracker.reset();
      early?.reset();
    },
  };
}
