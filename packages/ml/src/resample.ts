/**
 * Streaming resampler to YAMNet's 16 kHz, by windowed-sinc interpolation. Phones capture at
 * 48 kHz or 44.1 kHz; going down needs a low-pass first or high pitches fold back as noise,
 * and a plain decimation is not enough. The filter cuts just under 16 kHz / 2 and uses a
 * Blackman window, so the stopband is better than 70 dB, far beyond what the network can notice.
 */

const ZERO_CROSSINGS = 16;
const PHASES = 256;

export interface Resampler {
  /** Feed input samples at the input rate; returns the new 16 kHz samples. */
  push(block: Float32Array): Float32Array;
  reset(): void;
}

export function createResampler(inputRate: number, outputRate = 16000): Resampler {
  if (!(inputRate > 0) || !(outputRate > 0)) throw new RangeError("Sample rates must be positive");
  if (inputRate === outputRate) return { push: (b) => b.slice(), reset() {} };

  const step = inputRate / outputRate; // input samples per output sample
  // Cutoff in cycles per input sample. Going down it is 92% of the output Nyquist; going up the input's own.
  const cutoff = 0.5 * Math.min(1, outputRate / inputRate) * 0.92;
  const half = Math.ceil(ZERO_CROSSINGS / (2 * cutoff));
  const taps = 2 * half;

  // Kernel table: for each fractional offset, the weights of the `taps` input samples around it.
  const table = new Float64Array((PHASES + 1) * taps);
  for (let p = 0; p <= PHASES; p++) {
    const frac = p / PHASES;
    let sum = 0;
    for (let t = 0; t < taps; t++) {
      const x = t - half + 1 - frac; // distance from the output position to input sample t
      const sinc = x === 0 ? 2 * cutoff : Math.sin(2 * Math.PI * cutoff * x) / (Math.PI * x);
      const w = 0.42 + 0.5 * Math.cos((Math.PI * x) / half) + 0.08 * Math.cos((2 * Math.PI * x) / half);
      const value = Math.abs(x) < half ? sinc * w : 0;
      table[p * taps + t] = value;
      sum += value;
    }
    // Unit gain at DC for every phase, so the level never flutters.
    for (let t = 0; t < taps; t++) table[p * taps + t] = (table[p * taps + t] as number) / sum;
  }

  let history = new Float32Array(0); // input not yet fully used
  let historyStart = 0; // absolute input index of history[0]
  let nextOutput = 0; // index of the next output sample

  return {
    push(block) {
      const joined = new Float32Array(history.length + block.length);
      joined.set(history, 0);
      joined.set(block, history.length);
      const out: number[] = [];
      const available = historyStart + joined.length;
      for (;;) {
        const position = nextOutput * step; // absolute input position of this output
        const base = Math.floor(position);
        if (base + half >= available) break; // needs input that has not arrived
        const frac = position - base;
        const phase = frac * PHASES;
        const p0 = Math.floor(phase);
        const mix = phase - p0;
        const first = base - half + 1 - historyStart;
        let sum = 0;
        for (let t = 0; t < taps; t++) {
          const index = first + t;
          const sample = index >= 0 ? (joined[index] as number) : 0;
          const weight = (table[p0 * taps + t] as number) * (1 - mix) + (table[(p0 + 1) * taps + t] as number) * mix;
          sum += sample * weight;
        }
        out.push(sum);
        nextOutput++;
      }
      // Keep only what a future output can still reach.
      const keepFrom = Math.max(0, Math.floor(nextOutput * step) - half - historyStart);
      history = joined.slice(keepFrom);
      historyStart += keepFrom;
      return Float32Array.from(out);
    },
    reset() {
      history = new Float32Array(0);
      historyStart = 0;
      nextOutput = 0;
    },
  };
}
