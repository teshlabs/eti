import {
  createBandAnalyser,
  createCascade,
  highpassSection,
  createFeedbackDetector,
  type RingModel,
  createLeqMeter,
  createLoudnessMeter,
  createLowEndMeter,
  createWeightingFilter,
  createSibilanceMeter,
  createWeightedLevelMeter,
  type FeedbackReport,
  type LeqLevels,
  type LowEndReading,
  type SibilanceReading,
} from "@eti/dsp";
import { createListenGuard, type GuardReport } from "./guard";

/**
 * The measuring half of the engine: every meter the Live screen reads, fed from one
 * stream of mono samples. It is the same code in the AudioWorklet, in the replay tool
 * and in tests, so what is tested is what runs.
 *
 * All levels are dB relative to full scale. The app adds the phone's calibration offset
 * to show dB SPL.
 */

export interface AnalysisFrame {
  /** Seconds of audio processed so far. */
  timeSeconds: number;
  guard: GuardReport;
  loudness: { momentaryLufs: number; shortTermLufs: number };
  /** Slow (1 s) sound level: unweighted, A-weighted and C-weighted. C minus A shows how bass-heavy the room is. */
  level: { zSlowDbfs: number; aSlowDbfs: number; cSlowDbfs: number };
  /**
   * A-weighted Leq of each 100 ms block completed since the last frame, dBFS. The ambient floor and
   * the clarity measure read these, and a 1 s meter smears a pause of 0.3 s into the words around it.
   */
  leqFramesDbfs: number[];
  /** A-weighted Leq over 1, 10 and 60 minutes. */
  leqA: LeqLevels;
  /**
   * One-third-octave levels. `centres` never changes, so a consumer can keep the first copy.
   * `fastLevelsDb` is the same spectrum smoothed over 0.1 s instead of 1 s, for the frame-by-frame
   * balance fit; `fineLevelsDb` is that fast spectrum in sixth-octave bands, for the fine balance fit.
   * Both optional so recorded frames from before they existed still replay.
   */
  bands: { centres: number[]; levelsDb: number[]; fastLevelsDb?: number[]; fineLevelsDb?: number[] };
  /** Third-octave levels from a short 85 ms window with almost no smoothing, from 100 Hz: fast enough to see a pause between phrases. For the clarity measure only. */
  speechBands: { centres: number[]; levelsDb: number[] };
  lowEnd: LowEndReading;
  sibilance: SibilanceReading;
  /** The latest verdict, raised to ringing if it rang at any point since the last frame, so a short ring is never missed between two frames. */
  feedback: FeedbackReport;
}

export interface AnalysisPipeline {
  readonly sampleRate: number;
  /** Feed the next block of mono samples; any length. */
  push(block: Float32Array): void;
  /** Snapshot of every meter. Allocates, so call it about ten times a second, not per block. */
  frame(): AnalysisFrame;
  /** Takes on the feedback detector's ring model once it has loaded; it is kept through reset. */
  useRingModel(model: RingModel): void;
  reset(): void;
}

// Analysis windows. 16384 gives about 3 Hz bins, enough for third-octave bands down to
// about 50 Hz; the feedback detector needs finer detail up high and less below, so it
// uses 8192 with a 20 ms hop.
const BAND_FFT = 16384;
const BAND_HOP_SECONDS = 0.05;
const FEEDBACK_FFT = 8192;
const FEEDBACK_HOP_SECONDS = 0.02;

/**
 * Everything the meters see has first lost DC and anything under 20 Hz. A phone mic and its
 * converter carry a small DC offset, breathing and handling make sub-20 Hz bumps, and none of it
 * is sound anyone hears; left in, it reads as bass and corrupts the lowest bands. Fourth-order
 * Butterworth (two sections, Q 0.5412 and 1.3066), so the passband is flat to within 0.1 dB from
 * 50 Hz up and the cut is steep below 20 Hz. The listen guard is the one reader of the raw
 * signal, because handling is exactly what it looks for under 25 Hz.
 */
export const HIGHPASS_HZ = 20;
const HIGHPASS_QS = [0.5411961, 1.3065630] as const;

export function createAnalysisPipeline(options: { sampleRate: number; earlyFeedback?: boolean; riseFeedback?: boolean | "gate"; ringModel?: RingModel }): AnalysisPipeline {
  const { sampleRate } = options;
  if (!(sampleRate >= 24000)) throw new RangeError("sampleRate must be at least 24000");

  // About 85 ms of sound whatever the sample rate, rounded up to a power of two for the FFT.
  const speechFft = 2 ** Math.ceil(Math.log2(sampleRate * 0.085));

  let ringModel = options.ringModel;
  function build() {
    return {
      guard: createListenGuard(sampleRate),
      highpass: createCascade(HIGHPASS_QS.map((q) => highpassSection(HIGHPASS_HZ, sampleRate, q))),
      loudness: createLoudnessMeter(sampleRate),
      zSlow: createWeightedLevelMeter({ sampleRate, weighting: "Z", timeConstantSeconds: 1 }),
      aSlow: createWeightedLevelMeter({ sampleRate, weighting: "A", timeConstantSeconds: 1 }),
      cSlow: createWeightedLevelMeter({ sampleRate, weighting: "C", timeConstantSeconds: 1 }),
      leq: createLeqMeter({ sampleRate, weighting: "A" }),
      bands: createBandAnalyser({
        sampleRate,
        fftSize: BAND_FFT,
        hopSize: Math.round(sampleRate * BAND_HOP_SECONDS),
        perOctave: 3,
        minHz: 50,
        maxHz: Math.min(16000, sampleRate / 2 / 1.13),
        smoothingSeconds: 1,
        // One frame reaches the balance every 0.1 s, so 0.1 s of smoothing covers every bit of sound once.
        fastSmoothingSeconds: 0.1,
        finePerOctave: 6,
      }),
      speechBands: createBandAnalyser({
        sampleRate,
        fftSize: speechFft,
        hopSize: Math.min(speechFft, Math.round(sampleRate * 0.05)),
        perOctave: 3,
        minHz: 100,
        maxHz: Math.min(10000, sampleRate / 2 / 1.13),
        smoothingSeconds: 0.05,
      }),
      aFilter: createWeightingFilter("A", sampleRate),
      lowEnd: createLowEndMeter(sampleRate),
      sibilance: createSibilanceMeter(sampleRate),
      feedback: createFeedbackDetector({
        sampleRate,
        fftSize: FEEDBACK_FFT,
        hopSize: Math.round(sampleRate * FEEDBACK_HOP_SECONDS),
        ...(options.earlyFeedback ? { early: true as const } : {}),
        // Rings are found by how they grow, and a ring the tracker calls that never climbed in a straight line is
        // held back until it has lasted RISE_HOLD_SECONDS. Daniel chose this strict setting on 24 Dec 2026: on 198
        // held-out bench loops it called 4 of 126 safe loops (19 without the hold), at the cost of a ring that
        // grows too fast to fit being called only once it has lasted. `true` keeps every tracker ring.
        ...(options.riseFeedback === false ? {} : { rise: options.riseFeedback === true ? (true as const) : ("gate" as const) }),
        ...(ringModel ? { ringModel } : {}),
      }),
    };
  }

  let m = build();
  let samples = 0;
  let lastGuard: GuardReport = { confidence: 1, issues: [], levelDbfs: Number.NEGATIVE_INFINITY };
  let lastFeedback: FeedbackReport = { timeSeconds: 0, status: "clear", tones: [] };
  let ringingSinceFrame: FeedbackReport | null = null;
  let filtered = new Float32Array(2048);
  const blockSamples = Math.round(sampleRate * 0.1);
  let blockSum = 0;
  let blockCount = 0;
  let pendingBlocks: number[] = [];
  const weighted = new Float32Array(8192);

  return {
    sampleRate,
    push(raw) {
      samples += raw.length;
      lastGuard = m.guard.process(raw);
      if (filtered.length < raw.length) filtered = new Float32Array(raw.length);
      const block = filtered.subarray(0, raw.length);
      m.highpass.process(raw, block);
      m.loudness.push(block);
      m.zSlow.push(block);
      m.aSlow.push(block);
      m.cSlow.push(block);
      m.leq.push(block);
      // 100 ms blocks of A-weighted power, in step with the sample count and not with when frames are read.
      for (let at = 0; at < block.length; at += weighted.length) {
        const part = block.subarray(at, Math.min(block.length, at + weighted.length));
        const out = weighted.subarray(0, part.length);
        m.aFilter.process(part, out);
        for (let i = 0; i < out.length; i++) {
          const v = out[i] as number;
          blockSum += v * v;
          if (++blockCount === blockSamples) {
            pendingBlocks.push(blockSum > 1e-14 * blockCount ? 10 * Math.log10(blockSum / blockCount) : -140);
            blockSum = 0;
            blockCount = 0;
          }
        }
      }
      m.bands.push(block);
      m.speechBands.push(block);
      m.lowEnd.push(block);
      m.sibilance.push(block);
      for (const report of m.feedback.push(block)) {
        lastFeedback = report;
        if (report.status === "ringing") ringingSinceFrame = report;
      }
    },
    frame() {
      // Report the ring even if it has already faded by the time the frame is read.
      const feedback = ringingSinceFrame ?? lastFeedback;
      ringingSinceFrame = null;
      return {
        timeSeconds: samples / sampleRate,
        guard: lastGuard,
        loudness: { momentaryLufs: m.loudness.momentaryLufs(), shortTermLufs: m.loudness.shortTermLufs() },
        level: { zSlowDbfs: m.zSlow.levelDb(), aSlowDbfs: m.aSlow.levelDb(), cSlowDbfs: m.cSlow.levelDb() },
        leqFramesDbfs: pendingBlocks.splice(0),
        leqA: m.leq.levels(),
        bands: { centres: m.bands.bands.map((b) => b.centre), levelsDb: Array.from(m.bands.levelsDb), fastLevelsDb: Array.from(m.bands.fastLevelsDb), fineLevelsDb: Array.from(m.bands.fineLevelsDb) },
        speechBands: { centres: m.speechBands.bands.map((b) => b.centre), levelsDb: Array.from(m.speechBands.levelsDb) },
        lowEnd: m.lowEnd.reading(),
        sibilance: m.sibilance.reading(),
        feedback,
      };
    },
    useRingModel(model) {
      ringModel = model;
      m.feedback.useRingModel(model);
    },
    reset() {
      m = build();
      samples = 0;
      lastGuard = { confidence: 1, issues: [], levelDbfs: Number.NEGATIVE_INFINITY };
      lastFeedback = { timeSeconds: 0, status: "clear", tones: [] };
      ringingSinceFrame = null;
      blockSum = 0;
      blockCount = 0;
      pendingBlocks = [];
    },
  };
}
