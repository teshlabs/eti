/**
 * Candidate ringing tones in one spectrum frame, each with the three ratios that
 * separate feedback from music (Waterschoot and Moonen, "Fifty years of acoustic
 * feedback control"):
 *
 * - peak-to-average (PAPR): how far the peak stands above the whole spectrum.
 * - peak-to-neighbour (PNPR): how sharp it is. Feedback is one narrow line; a sung or
 *   played note has a wider skirt.
 * - peak-to-harmonic (PHPR): feedback has no overtones; an instrument has them.
 *
 * This file only measures. Deciding "that is feedback" needs the persistence and
 * growth over several frames, which lives in the tracker.
 */

export interface PeakOptions {
  sampleRate: number;
  /** Ignore peaks below this. Default 100 Hz: room modes and handling noise live here. */
  minHz?: number;
  /** Ignore peaks above this. Default 12000 Hz. */
  maxHz?: number;
  /** Keep at most this many peaks, loudest first. Default 8. */
  maxPeaks?: number;
}

export interface SpectralPeak {
  /** Centre bin of the peak. */
  bin: number;
  /** Frequency in Hz, refined between bins by parabolic interpolation. */
  frequency: number;
  /** Power of the peak (mean square, summed over its main lobe) in dB. For a steady tone this is its RMS level in dBFS. */
  levelDb: number;
  /** Peak bin power over the average bin power in the analysed range, in dB. */
  peakToAverageDb: number;
  /** Peak bin power over the power of the bins 4 to 8 either side, in dB. */
  peakToNeighbourDb: number;
  /**
   * Peak bin power over the strongest of its 2nd and 3rd harmonics, in dB. Equal to
   * the cap when no harmonic fits under Nyquist, which is the feedback-like answer.
   */
  peakToHarmonicDb: number;
}

/** Ratios are capped here so a clean synthetic tone gives a finite, comparable number. */
export const RATIO_CAP_DB = 80;

// Hann main lobe is 4 bins wide, so skirt bins start 4 away and the sidelobes there are
// already more than 40 dB down. Beyond 8 bins the neighbourhood is no longer "next to" it.
const NEIGHBOUR_NEAR = 4;
const NEIGHBOUR_FAR = 8;
const LOBE_HALF_WIDTH = 2;
const TINY = 1e-30;

function ratioDb(numerator: number, denominator: number): number {
  const db = 10 * Math.log10((numerator + TINY) / (denominator + TINY));
  return Math.min(RATIO_CAP_DB, db);
}

/**
 * Find peaks in a one-sided mean-square spectrum (length fftSize / 2 + 1), as made by
 * createSpectrumAnalyser, and measure each.
 */
export function findPeaks(spectrum: Float64Array, options: PeakOptions): SpectralPeak[] {
  const { sampleRate } = options;
  const minHz = options.minHz ?? 100;
  const maxHz = options.maxHz ?? 12000;
  const maxPeaks = options.maxPeaks ?? 8;
  const bins = spectrum.length;
  const binWidth = sampleRate / ((bins - 1) * 2);
  const first = Math.max(NEIGHBOUR_FAR, Math.ceil(minHz / binWidth));
  const last = Math.min(bins - 1 - NEIGHBOUR_FAR, Math.floor(maxHz / binWidth));
  if (last <= first) return [];

  let total = 0;
  for (let k = first; k <= last; k++) total += spectrum[k] as number;
  const average = total / (last - first + 1);

  const peaks: SpectralPeak[] = [];
  for (let k = first; k <= last; k++) {
    const p = spectrum[k] as number;
    // A local maximum over the whole main lobe, so a tone gives one peak and not its sidelobes.
    let isPeak = p > 0;
    for (let d = 1; d <= LOBE_HALF_WIDTH && isPeak; d++) {
      if ((spectrum[k - d] as number) >= p || (spectrum[k + d] as number) > p) isPeak = false;
    }
    if (!isPeak) continue;

    const a = Math.log((spectrum[k - 1] as number) + TINY);
    const b = Math.log(p + TINY);
    const c = Math.log((spectrum[k + 1] as number) + TINY);
    const curvature = a - 2 * b + c;
    const offset = curvature < 0 ? Math.max(-0.5, Math.min(0.5, (0.5 * (a - c)) / curvature)) : 0;

    let lobe = 0;
    for (let d = -LOBE_HALF_WIDTH; d <= LOBE_HALF_WIDTH; d++) lobe += spectrum[k + d] as number;

    let neighbourSum = 0;
    let neighbourCount = 0;
    for (let d = NEIGHBOUR_NEAR; d <= NEIGHBOUR_FAR; d++) {
      neighbourSum += (spectrum[k - d] as number) + (spectrum[k + d] as number);
      neighbourCount += 2;
    }

    const frequency = (k + offset) * binWidth;
    let strongestHarmonic = 0;
    let harmonicsFit = false;
    for (const multiple of [2, 3]) {
      const centre = Math.round((frequency * multiple) / binWidth);
      if (centre + 1 > bins - 1) continue;
      harmonicsFit = true;
      for (let d = -1; d <= 1; d++) strongestHarmonic = Math.max(strongestHarmonic, spectrum[centre + d] as number);
    }

    peaks.push({
      bin: k,
      frequency,
      levelDb: 10 * Math.log10(lobe + TINY),
      peakToAverageDb: ratioDb(p, average),
      peakToNeighbourDb: ratioDb(p, neighbourSum / neighbourCount),
      peakToHarmonicDb: harmonicsFit ? ratioDb(p, strongestHarmonic) : RATIO_CAP_DB,
    });
  }

  peaks.sort((x, y) => y.levelDb - x.levelDb);
  return peaks.slice(0, maxPeaks);
}
