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
export { createEarlyWarning } from "./feedback/early";
export { LINE_FEATURES, createLineWatcher, scoreLine } from "./feedback/lines";
export type { Line, LineModel, LineWatcher, LineWatcherOptions } from "./feedback/lines";
export { createRiseWatcher, riseSpectrum } from "./feedback/rise";
export { createRingJudge } from "./feedback/ring";
export type { RingModel } from "./feedback/ring";
export type { EarlyWarning, EarlyWarningDetector, EarlyWarningOptions } from "./feedback/early";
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
export { convolveReal, inverseFftInPlace, nextPowerOfTwo } from "./room/convolve";
export { createSweep, sweepTrain } from "./room/sweep";
export type { Sweep, SweepSpec } from "./room/sweep";
export { deconvolveSweep } from "./room/deconvolve";
export type { DeconvolveOptions, ImpulseResponse } from "./room/deconvolve";
export { OCTAVE_CENTRES, decayShape, reverberationByOctave, reverberationTime } from "./room/decay";
export type { DecayResult, DecayShape, OctaveDecay } from "./room/decay";
export { averageResponse, checkRepeatability, thirdOctaveResponse } from "./room/response";
export type { Repeatability, ResponseOptions, ThirdOctaveResponse } from "./room/response";
export { analyseProcessingTest, createProcessingTest } from "./room/processing-test";
export type { ProcessingTest, ProcessingVerdict } from "./room/processing-test";
export {
  SOUNDCHECK_GAP_SECONDS,
  SOUNDCHECK_PASSES,
  SOUNDCHECK_SWEEP,
  findFirstPassStart,
  measureRoom,
  slicePasses,
  soundcheckSweep,
} from "./room/measure";
export type { MeasureOptions, RoomMeasurement } from "./room/measure";
export { bandPower, estimateBalance, learnTemplate, normalise, powerToLevelDb, refineTemplate, solveWeights } from "./balance/nmf";
export { LEARN_ITERATIONS, LEARN_SEED, RESIDUAL_TRUST, SHAPES_FOR_BACKGROUND, SHAPES_PER_INPUT, estimateMix, learnShapes } from "./balance/shapes";
export type { MixEstimate, MixInput, ShapeOptions } from "./balance/shapes";
export { STABLE_SECONDS, STABLE_STD_DB, createInputTrust } from "./balance/trust";
export { FRAME_BALANCE_BETA, FRAME_BALANCE_ITERATIONS, createFrameBalance } from "./balance/stream";
export type { FrameBalance, FrameBalanceEstimate, FrameBalanceOptions } from "./balance/stream";
export type { InputTrust } from "./balance/trust";
export type { BalanceEstimate, SolveOptions, SolveResult, TemplateOptions } from "./balance/nmf";

export { MODULATION_HZ, STI_BANDS, modulationDepth, sti, stiFromIndices, transmissionIndex } from "./clarity/sti";
export { STIPA_DEPTH, STIPA_MIN_SECONDS, STIPA_MODULATION, measureStipa, stipaSignal } from "./clarity/stipa";
export type { StipaResult, StipaSignalOptions } from "./clarity/stipa";
export type { StiInput } from "./clarity/sti";
export { cents, envelopeShape, findOnsets, glideAfterStrike, onsetRhythm, pitchContour, spectralCentroid, spectralFlatness, talkingDrumScore, yinPitch } from "./instrument-physics";
export type { ContourPoint, EnvelopeShape, OnsetRhythm, PitchEstimate } from "./instrument-physics";
