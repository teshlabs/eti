import { createSpectrumAnalyser } from "../spectrum";
import { createEarlyWarning, type EarlyWarningOptions } from "./early";
import { findPeaks, type PeakOptions } from "./peaks";
import { createRingJudge, type RingModel } from "./ring";
import { createRiseWatcher, riseSpectrum } from "./rise";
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
   * has seen it climb, or its pitch held still when it was first called, or it has held RISE_HOLD_SECONDS; that stops held flute notes being called, but a very fast ring waits for the hold
   * instead of being called within a second. Off unless given.
   */
  rise?: true | "gate";
  /** A second opinion on each call (ring.ts). Needs `rise`, whose spectra it reads. */
  ringModel?: RingModel;
}

/**
 * A ring the rise watcher never saw climb (one already loud and steady before Etí listened) still counts once
 * the tracker has held it this long. On the bench the tracker called held flute notes ringing for up to 8.5 s in
 * a 40 s loop, so 2 s let every one through; a real ring goes on until someone acts.
 */
export const RISE_HOLD_SECONDS = 10;
/**
 * How still a ring's pitch must hold over 0.5 s, when the tracker first calls it, to go through at once, Hz about
 * its trend. On 198 held-out bench loops, rings wandered 0.11 Hz at most and held flute notes (10 cents of
 * vibrato) 1.7 Hz at least; with this, no flute loop was called. A steady test tone has no vibrato and is called.
 */
export const FAST_RING_WANDER_HZ = 0.5;
// A call missing for longer than this has ended; its next one starts its own age.
const CALL_GAP_SECONDS = 0.35;
// A confirmed pitch stays confirmed this long, so a ring that has stopped climbing (a limiter caught it) stays called.
const CONFIRMED_SECONDS = 30;

/** Samples in, feedback reports out: the whole feedback chain from raw audio. */
export interface FeedbackDetector {
  /** Feed mono samples. Returns one report per hop completed by this block, usually zero or one. */
  push(block: Float32Array): FeedbackReport[];
  /** Takes on the ring model (ring.ts) once it has loaded. */
  useRingModel(model: RingModel): void;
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
  const judgeFor = (model: RingModel) => createRingJudge({ model, ...riseSpectrum(sampleRate) });
  let judge = options.rise && options.ringModel ? judgeFor(options.ringModel) : null;
  const rise = options.rise ? createRiseWatcher({ sampleRate, onSpectrum: (power) => judge?.update(power) }) : null;
  // Since when each pitch has been called, whether or not the model let the call through.
  let calls: { frequency: number; since: number; last: number; stood: boolean }[] = [];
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
      if (!held) ringingSince.push((held = { frequency: t.frequency, since: clock, fast: (t.pitchWanderHz ?? Infinity) <= FAST_RING_WANDER_HZ }));
      // A ring whose pitch holds still goes through at once: a loop rings at one pitch, while a held flute or
      // voice note carries vibrato. That keeps fast rings, too quick for the rise watcher's two-second fit,
      // called within a second.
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

  function judgeRings(report: FeedbackReport, judge: NonNullable<ReturnType<typeof createRingJudge>>): void {
    calls = calls.filter((c) => clock - c.last <= CALL_GAP_SECONDS);
    for (const t of report.tones) {
      if (t.state !== "ringing") continue;
      let call = calls.find((c) => near(c.frequency, t.frequency));
      if (!call) calls.push((call = { frequency: t.frequency, since: clock, last: clock, stood: false }));
      call.frequency = t.frequency;
      call.last = clock;
      // Once let through, a call is not taken back: a warning that flickers is worse than one that stays.
      // A pitch seen climbing is not the model's to veto: those are the calls that come before the ring is loud.
      call.stood ||= confirmed.some((c) => near(c.frequency, t.frequency)) || judge.stands(t.frequency, clock - call.since);
      if (!call.stood) t.state = "watching";
    }
    for (const own of judge.own()) {
      const tone = report.tones.find((t) => near(t.frequency, own.frequency));
      if (tone) tone.state = "ringing";
      else report.tones.unshift({ frequency: own.frequency, levelDb: own.levelDb, growthDbPerSecond: 0, ageSeconds: 0, state: "ringing" });
    }
    // A ringing tone leads, as the app names the first.
    report.tones.sort((a, b) => Number(b.state === "ringing") - Number(a.state === "ringing"));
    report.status = report.tones.some((t) => t.state === "ringing") ? "ringing" : report.tones.length > 0 ? "watching" : "clear";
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
          if (judge) judgeRings(report, judge);
          reports.push(report);
        }
      }
      return reports;
    },
    useRingModel(model) {
      if (options.rise) judge = judgeFor(model);
    },
    reset() {
      rise?.reset();
      confirmed = [];
      ringingSince = [];
      calls = [];
      judge?.reset();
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
