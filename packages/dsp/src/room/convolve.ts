import { createFft, isPowerOfTwo } from "../fft";

/**
 * Linear convolution through the FFT, for the long signals of the room measurement
 * (a ten second sweep against its inverse is about a million samples each way, so the
 * direct sum is out of the question).
 *
 * Both inputs are real, so they are packed into one complex signal (a in the real part,
 * b in the imaginary part), transformed once, separated again by symmetry, multiplied
 * and transformed back. That halves the memory and the time against two transforms,
 * which matters on a phone.
 */

export function nextPowerOfTwo(n: number): number {
  let size = 2;
  while (size < n) size *= 2;
  return size;
}

export function inverseFftInPlace(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  if (!isPowerOfTwo(n)) throw new RangeError("Inverse FFT size must be a power of two");
  // ifft(x) = swap(fft(swap(x))) / N, so the forward transform is all that is needed.
  createFft(n).forward(im, re);
  const scale = 1 / n;
  for (let i = 0; i < n; i++) {
    re[i] = (re[i] as number) * scale;
    im[i] = (im[i] as number) * scale;
  }
}

export function convolveReal(a: ArrayLike<number>, b: ArrayLike<number>): Float64Array {
  if (a.length === 0 || b.length === 0) return new Float64Array(0);
  const outLength = a.length + b.length - 1;
  const size = nextPowerOfTwo(outLength);
  const re = new Float64Array(size);
  const im = new Float64Array(size);
  for (let i = 0; i < a.length; i++) re[i] = a[i] as number;
  for (let i = 0; i < b.length; i++) im[i] = b[i] as number;
  createFft(size).forward(re, im);

  // Split Z = A + iB, multiply, and write the product P = A * B into (re, im) in place.
  // Bins k and N-k are handled together because each needs the other's old value.
  const half = size / 2;
  for (let k = 0; k <= half; k++) {
    const j = (size - k) % size;
    const zkr = re[k] as number;
    const zki = im[k] as number;
    const zjr = re[j] as number;
    const zji = im[j] as number;
    // A_k = (Z_k + conj(Z_j)) / 2 ; B_k = (Z_k - conj(Z_j)) / (2i)
    const akr = (zkr + zjr) / 2;
    const aki = (zki - zji) / 2;
    const bkr = (zki + zji) / 2;
    const bki = -(zkr - zjr) / 2;
    const pr = akr * bkr - aki * bki;
    const pi = akr * bki + aki * bkr;
    re[k] = pr;
    im[k] = pi;
    if (j !== k) {
      // The product of two real signals' spectra is conjugate-symmetric.
      re[j] = pr;
      im[j] = -pi;
    }
  }
  inverseFftInPlace(re, im);
  return re.subarray(0, outLength);
}
