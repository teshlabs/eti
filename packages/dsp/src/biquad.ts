/** Second-order filter section, normalised so a0 = 1. */
export interface BiquadCoefficients {
  b0: number;
  b1: number;
  b2: number;
  a1: number;
  a2: number;
}

export interface Biquad {
  /** Filter `input` into `output`. They may be the same array. State carries over between calls. */
  process(input: Float32Array, output: Float32Array): void;
  /** Filter one sample. */
  step(x: number): number;
  reset(): void;
}

/** Direct form II transposed in doubles: well behaved for the low corner frequencies used here. */
export function createBiquad(c: BiquadCoefficients): Biquad {
  let z1 = 0;
  let z2 = 0;
  const step = (x: number): number => {
    const y = c.b0 * x + z1;
    z1 = c.b1 * x - c.a1 * y + z2;
    z2 = c.b2 * x - c.a2 * y;
    return y;
  };
  return {
    step,
    process(input, output) {
      for (let i = 0; i < input.length; i++) output[i] = step(input[i] as number);
    },
    reset() {
      z1 = 0;
      z2 = 0;
    },
  };
}

/** Magnitude response of a cascade of sections at one frequency, in dB. */
export function cascadeResponseDb(sections: BiquadCoefficients[], frequency: number, sampleRate: number): number {
  const w = (2 * Math.PI * frequency) / sampleRate;
  const cos1 = Math.cos(w);
  const sin1 = Math.sin(w);
  const cos2 = Math.cos(2 * w);
  const sin2 = Math.sin(2 * w);
  let magnitude = 1;
  for (const c of sections) {
    const numRe = c.b0 + c.b1 * cos1 + c.b2 * cos2;
    const numIm = -(c.b1 * sin1 + c.b2 * sin2);
    const denRe = 1 + c.a1 * cos1 + c.a2 * cos2;
    const denIm = -(c.a1 * sin1 + c.a2 * sin2);
    magnitude *= Math.hypot(numRe, numIm) / Math.hypot(denRe, denIm);
  }
  return 20 * Math.log10(magnitude);
}

/**
 * A cascade of biquads as one filter. Coefficients and state sit in flat typed arrays and
 * one loop runs every stage, with no function call per stage per sample: the meters run
 * about forty sections per sample on the audio thread, so this overhead is measurable.
 */
export function createCascade(sections: BiquadCoefficients[]): Biquad {
  const n = sections.length;
  const b0 = Float64Array.from(sections, (c) => c.b0);
  const b1 = Float64Array.from(sections, (c) => c.b1);
  const b2 = Float64Array.from(sections, (c) => c.b2);
  const a1 = Float64Array.from(sections, (c) => c.a1);
  const a2 = Float64Array.from(sections, (c) => c.a2);
  const z1 = new Float64Array(n);
  const z2 = new Float64Array(n);
  const step = (x: number): number => {
    let v = x;
    for (let i = 0; i < n; i++) {
      const y = (b0[i] as number) * v + (z1[i] as number);
      z1[i] = (b1[i] as number) * v - (a1[i] as number) * y + (z2[i] as number);
      z2[i] = (b2[i] as number) * v - (a2[i] as number) * y;
      v = y;
    }
    return v;
  };
  return {
    step,
    process(input, output) {
      for (let i = 0; i < input.length; i++) output[i] = step(input[i] as number);
    },
    reset() {
      z1.fill(0);
      z2.fill(0);
    },
  };
}

function rbjSection(
  kind: "lowpass" | "highpass",
  frequency: number,
  q: number,
  sampleRate: number,
): BiquadCoefficients {
  if (!(sampleRate > 0) || !(frequency > 0) || frequency >= sampleRate / 2 || !(q > 0)) {
    throw new RangeError("Need 0 < frequency < sampleRate / 2, q > 0 and sampleRate > 0");
  }
  const w = (2 * Math.PI * frequency) / sampleRate;
  const alpha = Math.sin(w) / (2 * q);
  const cos = Math.cos(w);
  const a0 = 1 + alpha;
  const edge = kind === "lowpass" ? (1 - cos) / 2 : (1 + cos) / 2;
  const middle = kind === "lowpass" ? 1 - cos : -(1 + cos);
  return {
    b0: edge / a0,
    b1: middle / a0,
    b2: edge / a0,
    a1: (-2 * cos) / a0,
    a2: (1 - alpha) / a0,
  };
}

/** Second-order low-pass (RBJ cookbook). q = 0.7071 is maximally flat (Butterworth). */
export function lowpassSection(frequency: number, sampleRate: number, q = Math.SQRT1_2): BiquadCoefficients {
  return rbjSection("lowpass", frequency, q, sampleRate);
}

/** Second-order high-pass (RBJ cookbook). */
export function highpassSection(frequency: number, sampleRate: number, q = Math.SQRT1_2): BiquadCoefficients {
  return rbjSection("highpass", frequency, q, sampleRate);
}
