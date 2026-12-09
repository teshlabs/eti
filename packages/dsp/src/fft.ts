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
      for (let len = 2; len <= size; len <<= 1) {
        const half = len >> 1;
        const step = size / len;
        for (let start = 0; start < size; start += len) {
          for (let k = 0; k < half; k++) {
            const wr = cos[k * step] as number;
            const wi = sin[k * step] as number;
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
