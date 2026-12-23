import { createSpectrumAnalyser } from "../spectrum";
import { createEarlyWarning, type EarlyWarningOptions } from "./early";
import { findPeaks, type PeakOptions } from "./peaks";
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
}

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
  const ring = new Float32Array(fftSize);
  const frame = new Float32Array(fftSize);
  let write = 0;
  let filled = 0;
  let sinceReading = 0;

  return {
    push(block) {
      const reports: FeedbackReport[] = [];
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
          reports.push(report);
        }
      }
      return reports;
    },
    reset() {
      ring.fill(0);
      write = 0;
      filled = 0;
      sinceReading = 0;
      tracker.reset();
      early?.reset();
    },
  };
}
