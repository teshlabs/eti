import { createCascade, type Biquad, type BiquadCoefficients } from "./biquad";

/**
 * K-weighting from ITU-R BS.1770: a high shelf that models the head, then a high-pass
 * that drops the lowest octaves. Coefficients are computed from the filter parameters
 * so any sample rate works; at 48 kHz they equal the published table.
 */
export function kWeightingSections(sampleRate: number): BiquadCoefficients[] {
  if (!(sampleRate > 0)) throw new RangeError("sampleRate must be positive");

  const shelfF0 = 1681.974450955533;
  const shelfGainDb = 3.999843853973347;
  const shelfQ = 0.7071752369554196;
  const k1 = Math.tan((Math.PI * shelfF0) / sampleRate);
  const vh = Math.pow(10, shelfGainDb / 20);
  const vb = Math.pow(vh, 0.4996667741545416);
  const a0 = 1 + k1 / shelfQ + k1 * k1;
  const shelf: BiquadCoefficients = {
    b0: (vh + (vb * k1) / shelfQ + k1 * k1) / a0,
    b1: (2 * (k1 * k1 - vh)) / a0,
    b2: (vh - (vb * k1) / shelfQ + k1 * k1) / a0,
    a1: (2 * (k1 * k1 - 1)) / a0,
    a2: (1 - k1 / shelfQ + k1 * k1) / a0,
  };

  const hpF0 = 38.13547087602444;
  const hpQ = 0.5003270373238773;
  const k2 = Math.tan((Math.PI * hpF0) / sampleRate);
  const d0 = 1 + k2 / hpQ + k2 * k2;
  const highpass: BiquadCoefficients = {
    b0: 1,
    b1: -2,
    b2: 1,
    a1: (2 * (k2 * k2 - 1)) / d0,
    a2: (1 - k2 / hpQ + k2 * k2) / d0,
  };

  return [shelf, highpass];
}

export function createKWeightingFilter(sampleRate: number): Biquad {
  return createCascade(kWeightingSections(sampleRate));
}
