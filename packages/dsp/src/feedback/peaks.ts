/**
 * Candidate ringing tones in one spectrum frame, each with the three ratios that
 * separate feedback from music (Waterschoot and Moonen, "Fifty years of acoustic
 * feedback control"):
 *
 * - peak-to-average (PAPR): how far the peak stands above the whole spectrum.
 * - peak-to-neighbour (PNPR): how sharp it is. Feedback is one narrow line; a sung or
 *   played note has a wider skirt.
 * - peak-to-harmonic (PHPR): feedback has no overtones and no fundamental under it; an
 *   instrument has both. A held note's top partial looks like a lone tone until you see
 *   that its fundamental and lower partials are sounding at f/2, f/3 and so on.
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
   * Peak bin power over the related lines, in dB: taking the peak as the nth partial of a note
   * (n up to 10), the second strongest of that note's other partials, for the n that gives the
   * strongest. Each related line is counted only for what it rises above the noise around it,
   * so a harmonic sitting in the room noise reads as absent. Equal to the cap when no series has
   * two other partials, which is the feedback-like answer.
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
// A peak is tied to an instrument when it is the nth partial of a note (n up to 10) and at least two
// other partials of that note sound: of the fundamental's first few multiples up to three past n. Two
// are asked for, not one, because a lone line at some related pitch is common in a full band and a
// second ring of the same loop often sits near one; one coincidence hid real rings. Asking for any
// partial of the series, not just twice, three times and simple fractions, catches a note's 7th
// partial, which a soft pad rang the alarm on (feedback bench, 20 Dec 2026).
const MAX_PARTIAL = 10;
const PARTIALS_PAST = 3;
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

  // Noise has a local maximum every few bins, and measuring each is the expensive part. Rank
  // the maxima by bin power first and measure only the strongest few; the loudest peaks by
  // lobe power are always among them.
  const keep = Math.max(maxPeaks * 2, 8);
  const candidates: number[] = [];
  for (let k = first; k <= last; k++) {
    const p = spectrum[k] as number;
    // A local maximum over the whole main lobe, so a tone gives one peak and not its sidelobes.
    let isPeak = p > 0;
    for (let d = 1; d <= LOBE_HALF_WIDTH && isPeak; d++) {
      if ((spectrum[k - d] as number) >= p || (spectrum[k + d] as number) > p) isPeak = false;
    }
    if (!isPeak) continue;
    if (candidates.length === keep && p <= (spectrum[candidates[keep - 1] as number] as number)) continue;
    let at = candidates.length < keep ? candidates.length : keep - 1;
    while (at > 0 && (spectrum[candidates[at - 1] as number] as number) < p) {
      candidates[at] = candidates[at - 1] as number;
      at--;
    }
    candidates[at] = k;
  }

  const peaks: SpectralPeak[] = [];
  for (const k of candidates) {
    const p = spectrum[k] as number;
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
    // How far a related line rises over the floor around it, or 0 when there is no line there.
    const lineAt = (hz: number): number => {
      const centre = Math.round(hz / binWidth);
      // Need room either side for both the line and the floor around it.
      if (centre - NEIGHBOUR_FAR < 1 || centre + NEIGHBOUR_FAR > bins - 1) return 0;
      // A related line must be a peak of its own. Taking the largest of three bins also picked up the
      // skirt of an unrelated strong note a couple of bins away, which hid a real ring from the test.
      let line = 0;
      for (let d = -1; d <= 1; d++) {
        const v = spectrum[centre + d] as number;
        if (v >= (spectrum[centre + d - 1] as number) && v >= (spectrum[centre + d + 1] as number)) line = Math.max(line, v);
      }
      let floor = 0;
      for (let d = NEIGHBOUR_NEAR; d <= NEIGHBOUR_FAR; d++) floor += (spectrum[centre - d] as number) + (spectrum[centre + d] as number);
      floor /= 2 * (NEIGHBOUR_FAR - NEIGHBOUR_NEAR + 1);
      return Math.max(0, line - floor);
    };
    // For each n, the second strongest of the other partials: a series counts only with two of them.
    let strongestRelated = 0;
    for (let n = 1; n <= MAX_PARTIAL; n++) {
      const f0 = frequency / n;
      if (f0 < 40) break;
      let first = 0;
      let second = 0;
      for (let m = 1; m <= n + PARTIALS_PAST; m++) {
        if (m === n || Math.abs(m * f0 - frequency) < NEIGHBOUR_FAR * binWidth) continue;
        const v = lineAt(m * f0);
        if (v > first) {
          second = first;
          first = v;
        } else if (v > second) second = v;
      }
      strongestRelated = Math.max(strongestRelated, second);
    }

    peaks.push({
      bin: k,
      frequency,
      levelDb: 10 * Math.log10(lobe + TINY),
      peakToAverageDb: ratioDb(p, average),
      peakToNeighbourDb: ratioDb(p, neighbourSum / neighbourCount),
      peakToHarmonicDb: ratioDb(p, strongestRelated),
    });
  }

  peaks.sort((x, y) => y.levelDb - x.levelDb);
  return peaks.slice(0, maxPeaks);
}
