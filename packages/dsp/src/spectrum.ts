import { createRealFft, hannWindow } from "./fft";

/**
 * Windowed one-sided mean-square spectrum.
 *
 * Scaling follows Parseval: summing every bin gives the mean square of the input
 * frame, so a sine of amplitude A reads A^2 / 2 in total (its RMS squared) wherever
 * it falls between bins. Band levels in dBFS are then directly comparable with the
 * RMS level of the signal.
 */
export interface SpectrumAnalyser {
  readonly fftSize: number;
  /** Mean-square per bin, length fftSize / 2 + 1. The returned array is reused. */
  analyse(frame: Float32Array): Float64Array;
}

export function createSpectrumAnalyser(fftSize: number): SpectrumAnalyser {
  const fft = createRealFft(fftSize);
  const window = hannWindow(fftSize);
  let windowPower = 0;
  for (let i = 0; i < fftSize; i++) windowPower += (window[i] as number) ** 2;

  const windowed = new Float64Array(fftSize);
  const re = new Float64Array(fftSize / 2 + 1);
  const im = new Float64Array(fftSize / 2 + 1);
  const out = new Float64Array(fftSize / 2 + 1);
  const scale = 1 / (fftSize * windowPower);

  return {
    fftSize,
    analyse(frame) {
      if (frame.length !== fftSize) throw new RangeError("Frame length must equal the FFT size");
      for (let i = 0; i < fftSize; i++) windowed[i] = (frame[i] as number) * (window[i] as number);
      fft.forward(windowed, re, im);
      for (let k = 0; k <= fftSize / 2; k++) {
        const p = (re[k] as number) ** 2 + (im[k] as number) ** 2;
        // Bins other than DC and Nyquist stand for a positive and a negative frequency.
        out[k] = (k === 0 || k === fftSize / 2 ? 1 : 2) * p * scale;
      }
      return out;
    },
  };
}
