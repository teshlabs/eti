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

/** A cascade of biquads as one filter. */
export function createCascade(sections: BiquadCoefficients[]): Biquad {
  const stages = sections.map(createBiquad);
  const step = (x: number): number => {
    let v = x;
    for (const s of stages) v = s.step(v);
    return v;
  };
  return {
    step,
    process(input, output) {
      for (let i = 0; i < input.length; i++) output[i] = step(input[i] as number);
    },
    reset() {
      for (const s of stages) s.reset();
    },
  };
}
