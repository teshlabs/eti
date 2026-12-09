export const PACKAGE_NAME = "@eti/dsp";
export * as testing from "./testing";
export { createFft, createRealFft, hannWindow, isPowerOfTwo } from "./fft";
export type { Fft, RealFft } from "./fft";
export { createSpectrumAnalyser } from "./spectrum";
export type { SpectrumAnalyser } from "./spectrum";
export { fractionalOctaveBands, bandPowers, minReliableHz, powerToDb } from "./bands";
export type { Band, BandsPerOctave } from "./bands";
export { createBandAnalyser } from "./band-analyser";
export type { BandAnalyser, BandAnalyserOptions } from "./band-analyser";
export { createBiquad, createCascade, cascadeResponseDb, lowpassSection, highpassSection } from "./biquad";
export type { Biquad, BiquadCoefficients } from "./biquad";
export { weightingDb, weightingSections, createWeightingFilter } from "./weighting";
export type { WeightingKind } from "./weighting";
export { kWeightingSections, createKWeightingFilter } from "./k-weighting";
export { createLoudnessMeter } from "./loudness";
export type { LoudnessMeter } from "./loudness";
export { findPeaks, RATIO_CAP_DB } from "./feedback/peaks";
export type { PeakOptions, SpectralPeak } from "./feedback/peaks";
export { createFeedbackTracker } from "./feedback/tracker";
export type {
  FeedbackReport,
  FeedbackStatus,
  FeedbackTracker,
  FeedbackTrackerOptions,
  ToneState,
  TrackedTone,
} from "./feedback/tracker";
export { createFeedbackDetector } from "./feedback/detector";
export type { FeedbackDetector, FeedbackDetectorOptions } from "./feedback/detector";
export { createLeqMeter } from "./leq";
export type { LeqLevels, LeqMeter, LeqOptions, LeqWeighting } from "./leq";
export { createBandFilter } from "./band-filter";
export { createLowEndMeter } from "./low-end";
export type { LowEndMeter, LowEndReading } from "./low-end";
export { createSibilanceMeter } from "./sibilance";
export type { SibilanceMeter, SibilanceReading } from "./sibilance";
export { createWeightedLevelMeter } from "./weighted-level";
export type { WeightedLevelMeter, WeightedLevelOptions } from "./weighted-level";
