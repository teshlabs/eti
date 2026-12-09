import { createCascade, highpassSection, lowpassSection, type Biquad } from "./biquad";

/**
 * Band-pass for measuring the level in a region: a Linkwitz-Riley (two identical
 * Butterworth sections) high-pass and low-pass at the edges. That gives unity gain
 * across the middle, 6 dB down at each edge and 24 dB per octave beyond, so the
 * band energy is close to the energy of the sound that is actually inside the band.
 */
export function createBandFilter(lowHz: number, highHz: number, sampleRate: number): Biquad {
  if (!(lowHz > 0) || !(highHz > lowHz)) throw new RangeError("Need 0 < lowHz < highHz");
  return createCascade([
    highpassSection(lowHz, sampleRate),
    highpassSection(lowHz, sampleRate),
    lowpassSection(highHz, sampleRate),
    lowpassSection(highHz, sampleRate),
  ]);
}
