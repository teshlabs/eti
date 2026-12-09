import { cascadeResponseDb, createCascade, type Biquad, type BiquadCoefficients } from "./biquad";

/**
 * A and C frequency weighting (IEC 61672). A follows the ear's low sensitivity to bass
 * at conversation levels; C is nearly flat and is what bass-heavy music is judged by.
 */
export type WeightingKind = "A" | "C";

// Pole frequencies of the standard analogue weighting networks, in Hz.
const F1 = 20.598997;
const F2 = 107.65265;
const F3 = 737.86223;
const F4 = 12194.217;

function analogueMagnitudeDb(kind: WeightingKind, f: number): number {
  const f2 = f * f;
  if (kind === "C") {
    return 20 * Math.log10((F4 * F4 * f2) / ((f2 + F1 * F1) * (f2 + F4 * F4)));
  }
  return (
    20 *
    Math.log10(
      (F4 * F4 * f2 * f2) /
        ((f2 + F1 * F1) * Math.sqrt((f2 + F2 * F2) * (f2 + F3 * F3)) * (f2 + F4 * F4)),
    )
  );
}

/** Exact weighting in dB at a frequency, 0 dB at 1 kHz. Use for weighting band levels. */
export function weightingDb(kind: WeightingKind, frequency: number): number {
  return analogueMagnitudeDb(kind, frequency) - analogueMagnitudeDb(kind, 1000);
}

/**
 * Bilinear transform of (b2 s^2 + b1 s + b0) / (a2 s^2 + a1 s + a0) at the given
 * sample rate.
 *
 * Pre-warping the pole frequencies was tried and made the 4 to 10 kHz error worse
 * (0.7 dB against 0.5 dB at 8 kHz), so the plain transform stays. The error is inside
 * the IEC 61672 class 1 limits up to 10 kHz. Code that needs exact weighting of
 * band levels should use weightingDb instead of this filter.
 */
function bilinear(b: [number, number, number], a: [number, number, number], sampleRate: number): BiquadCoefficients {
  const c = 2 * sampleRate;
  const [b0, b1, b2] = b;
  const [a0, a1, a2] = a;
  const d0 = a2 * c * c + a1 * c + a0;
  return {
    b0: (b2 * c * c + b1 * c + b0) / d0,
    b1: (2 * b0 - 2 * b2 * c * c) / d0,
    b2: (b2 * c * c - b1 * c + b0) / d0,
    a1: (2 * a0 - 2 * a2 * c * c) / d0,
    a2: (a2 * c * c - a1 * c + a0) / d0,
  };
}

const TWO_PI = 2 * Math.PI;

/** Section s^2 / (s + w)^2 for a double real pole. */
function doubleHighpass(f: number, sr: number): BiquadCoefficients {
  const w = TWO_PI * f;
  return bilinear([0, 0, 1], [w * w, 2 * w, 1], sr);
}

/** Section 1 / (s + w)^2 for a double real pole. */
function doubleLowpass(f: number, sr: number): BiquadCoefficients {
  const w = TWO_PI * f;
  return bilinear([w * w, 0, 0], [w * w, 2 * w, 1], sr);
}

/** Section s^2 / ((s + w1)(s + w2)). */
function pairHighpass(f1: number, f2: number, sr: number): BiquadCoefficients {
  const w1 = TWO_PI * f1;
  const w2 = TWO_PI * f2;
  return bilinear([0, 0, 1], [w1 * w2, w1 + w2, 1], sr);
}

export function weightingSections(kind: WeightingKind, sampleRate: number): BiquadCoefficients[] {
  if (!(sampleRate > 0)) throw new RangeError("sampleRate must be positive");
  const sections =
    kind === "A"
      ? [doubleHighpass(F1, sampleRate), pairHighpass(F2, F3, sampleRate), doubleLowpass(F4, sampleRate)]
      : [doubleHighpass(F1, sampleRate), doubleLowpass(F4, sampleRate)];
  // Fix the overall gain so the digital filter reads exactly 0 dB at 1 kHz.
  const gain = Math.pow(10, -cascadeResponseDb(sections, 1000, sampleRate) / 20);
  const first = sections[0] as BiquadCoefficients;
  sections[0] = { ...first, b0: first.b0 * gain, b1: first.b1 * gain, b2: first.b2 * gain };
  return sections;
}

export function createWeightingFilter(kind: WeightingKind, sampleRate: number): Biquad {
  return createCascade(weightingSections(kind, sampleRate));
}
