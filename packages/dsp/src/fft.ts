/**
 * In-place radix-2 FFT for a fixed power-of-two size. Twiddles and the bit-reversal
 * table are built once, because the analyser calls this about 50 times a second and
 * must not allocate on the audio thread.
 */
export interface Fft {
  readonly size: number;
  /** Forward transform of (re, im), in place. Both arrays must have length `size`. */
  forward(re: Float64Array, im: Float64Array): void;
}

export function isPowerOfTwo(n: number): boolean {
  return Number.isInteger(n) && n >= 2 && (n & (n - 1)) === 0;
}

export function createFft(size: number): Fft {
  if (!isPowerOfTwo(size)) throw new RangeError("FFT size must be a power of two, at least 2");

  const bits = Math.log2(size);
  const reverse = new Uint32Array(size);
  for (let i = 0; i < size; i++) {
    let r = 0;
    for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b);
    reverse[i] = r;
  }
  const cos = new Float64Array(size / 2);
  const sin = new Float64Array(size / 2);
  for (let i = 0; i < size / 2; i++) {
    cos[i] = Math.cos((2 * Math.PI * i) / size);
    sin[i] = -Math.sin((2 * Math.PI * i) / size);
  }
  // The same twiddles laid out stage by stage, so each stage reads its own in order rather than striding
  // through the whole table; the values are the same numbers, so the results do not change.
  const stageCos = new Float64Array(size);
  const stageSin = new Float64Array(size);
  for (let len = 2, at = 0; len <= size; len <<= 1) {
    const half = len >> 1;
    const step = size / len;
    for (let k = 0; k < half; k++) {
      stageCos[at + k] = cos[k * step] as number;
      stageSin[at + k] = sin[k * step] as number;
    }
    at += half;
  }

  return {
    size,
    forward(re, im) {
      if (re.length !== size || im.length !== size) throw new RangeError("Buffers must match the FFT size");
      for (let i = 0; i < size; i++) {
        const j = reverse[i] as number;
        if (j > i) {
          const tr = re[i] as number;
          re[i] = re[j] as number;
          re[j] = tr;
          const ti = im[i] as number;
          im[i] = im[j] as number;
          im[j] = ti;
        }
      }
      for (let len = 2, at = 0; len <= size; at += len >> 1, len <<= 1) {
        const half = len >> 1;
        for (let start = 0; start < size; start += len) {
          for (let k = 0; k < half; k++) {
            const wr = stageCos[at + k] as number;
            const wi = stageSin[at + k] as number;
            const a = start + k;
            const b = a + half;
            const xr = (re[b] as number) * wr - (im[b] as number) * wi;
            const xi = (re[b] as number) * wi + (im[b] as number) * wr;
            re[b] = (re[a] as number) - xr;
            im[b] = (im[a] as number) - xi;
            re[a] = (re[a] as number) + xr;
            im[a] = (im[a] as number) + xi;
          }
        }
      }
    },
  };
}

/** Periodic Hann window. Periodic (not symmetric) is the right choice for spectral analysis. */
export function hannWindow(size: number): Float64Array {
  const w = new Float64Array(size);
  for (let i = 0; i < size; i++) w[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size);
  return w;
}

/**
 * FFT of a real signal using one complex FFT of half the size: even samples go in the
 * real part, odd samples in the imaginary part, and the two spectra are separated
 * afterwards. About twice as fast as running the complex transform on real data, which
 * matters because the feedback detector and the band analyser each run one every
 * few tens of milliseconds on the audio thread.
 */
export interface RealFft {
  readonly size: number;
  /**
   * Transform `input` (length size) and write bins 0 to size/2 into outRe and outIm
   * (length size/2 + 1). `input` is not changed.
   */
  forward(input: Float64Array, outRe: Float64Array, outIm: Float64Array): void;
}

export function createRealFft(size: number): RealFft {
  if (!isPowerOfTwo(size) || size < 4) throw new RangeError("Real FFT size must be a power of two, at least 4");
  const half = size / 2;
  const fft = createFft(half);
  const re = new Float64Array(half);
  const im = new Float64Array(half);
  const cos = new Float64Array(half + 1);
  const sin = new Float64Array(half + 1);
  for (let k = 0; k <= half; k++) {
    cos[k] = Math.cos((2 * Math.PI * k) / size);
    sin[k] = Math.sin((2 * Math.PI * k) / size);
  }
  return {
    size,
    forward(input, outRe, outIm) {
      if (input.length !== size) throw new RangeError("Input must match the FFT size");
      for (let n = 0; n < half; n++) {
        re[n] = input[2 * n] as number;
        im[n] = input[2 * n + 1] as number;
      }
      fft.forward(re, im);
      for (let k = 0; k <= half; k++) {
        const a = k % half;
        const b = (half - k) % half;
        const zr = re[a] as number;
        const zi = im[a] as number;
        const yr = re[b] as number;
        const yi = -(im[b] as number); // conjugate of Z[half - k]
        // Even part E = (Z[k] + conj(Z[half-k])) / 2, odd part O = (Z[k] - conj(Z[half-k])) / (2i).
        const er = (zr + yr) / 2;
        const ei = (zi + yi) / 2;
        const or = (zi - yi) / 2;
        const oi = -(zr - yr) / 2;
        // X[k] = E + e^{-2 pi i k / N} O
        const c = cos[k] as number;
        const s = -(sin[k] as number);
        outRe[k] = er + (or * c - oi * s);
        outIm[k] = ei + (or * s + oi * c);
      }
    },
  };
}
