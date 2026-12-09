/**
 * Fractional-octave bands on the base-ten system of IEC 61260: centres sit at
 * 1000 Hz * 10^(3k / (10 N)) for N bands per octave, edges half a band either side.
 * These are the bands the volunteer's mental model of "low, mid, high" is built on,
 * and the ones room-correction tools show.
 */
export interface Band {
  centre: number;
  low: number;
  high: number;
}

export type BandsPerOctave = 3 | 6;

export function fractionalOctaveBands(perOctave: BandsPerOctave, minHz: number, maxHz: number): Band[] {
  if (!(minHz > 0) || !(maxHz > minHz)) throw new RangeError("Need 0 < minHz < maxHz");
  const octaveRatio = Math.pow(10, 0.3);
  const edge = Math.pow(octaveRatio, 1 / (2 * perOctave));
  const bands: Band[] = [];
  // Index 0 is the 1 kHz band. Walk far enough in both directions, keep what fits.
  for (let k = -12 * perOctave; k <= 6 * perOctave; k++) {
    const centre = 1000 * Math.pow(octaveRatio, k / perOctave);
    const low = centre / edge;
    const high = centre * edge;
    if (centre >= minHz && centre <= maxHz) bands.push({ centre, low, high });
  }
  return bands;
}

/**
 * Mean-square power in each band from a one-sided mean-square spectrum.
 *
 * Each FFT bin stands for the frequency range centred on it and one bin wide, and
 * its power is shared among bands by how much of that range each band covers. That
 * keeps the total right when a band is narrower than a bin. It cannot add
 * resolution: below about 4 bins per band the reading is smeared, so the caller
 * should pick an FFT size that gives low bands enough bins (see minReliableHz).
 */
export function bandPowers(spectrum: Float64Array, sampleRate: number, bands: Band[]): Float64Array {
  const binWidth = sampleRate / ((spectrum.length - 1) * 2);
  const out = new Float64Array(bands.length);
  for (let b = 0; b < bands.length; b++) {
    const band = bands[b] as Band;
    const first = Math.max(0, Math.floor(band.low / binWidth - 0.5));
    const last = Math.min(spectrum.length - 1, Math.ceil(band.high / binWidth + 0.5));
    let sum = 0;
    for (let k = first; k <= last; k++) {
      const binLow = (k - 0.5) * binWidth;
      const binHigh = (k + 0.5) * binWidth;
      const overlap = Math.min(band.high, binHigh) - Math.max(band.low, binLow);
      if (overlap > 0) sum += (spectrum[k] as number) * (overlap / binWidth);
    }
    out[b] = sum;
  }
  return out;
}

/** Lowest centre frequency with at least 4 FFT bins across its band. */
export function minReliableHz(fftSize: number, sampleRate: number, perOctave: BandsPerOctave): number {
  const binWidth = sampleRate / fftSize;
  const octaveRatio = Math.pow(10, 0.3);
  const relativeWidth = Math.pow(octaveRatio, 1 / (2 * perOctave)) - Math.pow(octaveRatio, -1 / (2 * perOctave));
  return (4 * binWidth) / relativeWidth;
}

export function powerToDb(power: number): number {
  return power > 0 ? 10 * Math.log10(power) : Number.NEGATIVE_INFINITY;
}
