import { bandPowers, fractionalOctaveBands, powerToDb, type Band, type BandsPerOctave } from "./bands";
import { createSpectrumAnalyser } from "./spectrum";

export interface BandAnalyserOptions {
  sampleRate: number;
  fftSize: number;
  /** New reading every this many samples. */
  hopSize: number;
  perOctave: BandsPerOctave;
  minHz: number;
  maxHz: number;
  /** Time constant of the smoothing in seconds. 0 turns smoothing off. */
  smoothingSeconds: number;
  /**
   * A second, shorter smoothing of the same spectrum, read from `fastLevelsDb`. The balance fit needs
   * frames where a kick, a word or a chord shows in the frames it happens in; the meters need the calm
   * one. Both come from the one FFT, so the second costs a few additions per band.
   */
  fastSmoothingSeconds?: number;
  /**
   * Narrower bands read from the same FFT with the fast smoothing, from `fineLevelsDb`. The balance fit
   * told parts apart better on sixth-octave bands than on third-octave ones (tools/replay balance-eval),
   * because a keyboard's and a voice's spectra differ in detail the wider bands average away.
   */
  finePerOctave?: BandsPerOctave;
}

/**
 * Streaming band analyser: accepts blocks of any length, and every hopSize samples
 * refreshes smoothed band levels. Smoothing is done on power, not dB, so a short
 * spike does not drag the average down the way averaging decibels would.
 */
export interface BandAnalyser {
  readonly bands: Band[];
  /** Smoothed band levels in dBFS (negative infinity for silence). Updated in place. */
  readonly levelsDb: Float64Array;
  /** Band levels with `fastSmoothingSeconds` of smoothing, or the same as `levelsDb` when that is not set. */
  readonly fastLevelsDb: Float64Array;
  /** The `finePerOctave` bands, empty when that is not set. */
  readonly fineBands: Band[];
  /** Levels of the fine bands with the fast smoothing (or the main one, when no fast smoothing is set). */
  readonly fineLevelsDb: Float64Array;
  /** Feed samples. Returns true if a new reading was produced. */
  push(block: Float32Array): boolean;
}

export function createBandAnalyser(options: BandAnalyserOptions): BandAnalyser {
  const { sampleRate, fftSize, hopSize, smoothingSeconds } = options;
  if (!Number.isInteger(hopSize) || hopSize <= 0 || hopSize > fftSize) {
    throw new RangeError("hopSize must be a whole number from 1 to fftSize");
  }
  const bands = fractionalOctaveBands(options.perOctave, options.minHz, options.maxHz);
  const spectrum = createSpectrumAnalyser(fftSize);
  const alpha = smoothingSeconds > 0 ? 1 - Math.exp(-hopSize / sampleRate / smoothingSeconds) : 1;
  const fastSeconds = options.fastSmoothingSeconds;
  const fastAlpha = fastSeconds === undefined ? null : fastSeconds > 0 ? 1 - Math.exp(-hopSize / sampleRate / fastSeconds) : 1;

  // Ring of the latest fftSize samples; frame is the unrolled copy handed to the FFT.
  const ring = new Float32Array(fftSize);
  const frame = new Float32Array(fftSize);
  let write = 0;
  let filled = 0;
  let sinceReading = 0;
  const smoothed = new Float64Array(bands.length);
  let primed = false;
  const levelsDb = new Float64Array(bands.length).fill(Number.NEGATIVE_INFINITY);
  const fastSmoothed = new Float64Array(bands.length);
  const fastLevelsDb = fastAlpha === null ? levelsDb : new Float64Array(bands.length).fill(Number.NEGATIVE_INFINITY);
  const fineBands = options.finePerOctave === undefined ? [] : fractionalOctaveBands(options.finePerOctave, options.minHz, options.maxHz);
  const fineAlpha = fastAlpha ?? alpha;
  const fineSmoothed = new Float64Array(fineBands.length);
  const fineLevelsDb = new Float64Array(fineBands.length).fill(Number.NEGATIVE_INFINITY);

  return {
    bands,
    levelsDb,
    fastLevelsDb,
    fineBands,
    fineLevelsDb,
    push(block) {
      let produced = false;
      for (let i = 0; i < block.length; i++) {
        ring[write] = block[i] as number;
        write = (write + 1) % fftSize;
        if (filled < fftSize) filled++;
        sinceReading++;
        if (filled === fftSize && sinceReading >= hopSize) {
          sinceReading = 0;
          frame.set(ring.subarray(write), 0);
          frame.set(ring.subarray(0, write), fftSize - write);
          const magnitudes = spectrum.analyse(frame);
          const power = bandPowers(magnitudes, sampleRate, bands);
          if (fineBands.length > 0) {
            const fine = bandPowers(magnitudes, sampleRate, fineBands);
            for (let b = 0; b < fineBands.length; b++) {
              const p = fine[b] as number;
              fineSmoothed[b] = primed ? (fineSmoothed[b] as number) + fineAlpha * (p - (fineSmoothed[b] as number)) : p;
              fineLevelsDb[b] = powerToDb(fineSmoothed[b] as number);
            }
          }
          for (let b = 0; b < bands.length; b++) {
            const p = power[b] as number;
            smoothed[b] = primed ? (smoothed[b] as number) + alpha * (p - (smoothed[b] as number)) : p;
            levelsDb[b] = powerToDb(smoothed[b] as number);
            if (fastAlpha !== null) {
              fastSmoothed[b] = primed ? (fastSmoothed[b] as number) + fastAlpha * (p - (fastSmoothed[b] as number)) : p;
              fastLevelsDb[b] = powerToDb(fastSmoothed[b] as number);
            }
          }
          primed = true;
          produced = true;
        }
      }
      return produced;
    },
  };
}
