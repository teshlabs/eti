import { describe, expect, it } from "vitest";
import { createFft } from "../fft";
import { createRng, gaussian } from "../testing/random";
import { rms } from "../testing/signals";
import { STI_BANDS, sti } from "./sti";
import { STIPA_MIN_SECONDS, measureStipa, stipaSignal } from "./stipa";

const SR = 32000;

/** Convolve with a purely diffuse decay (no direct sound), the case the formula in sti.ts describes. */
function diffuseRoom(x: Float32Array, rt60: number, seed: number): Float32Array {
  const rng = createRng(seed);
  const irLength = Math.round(1.5 * rt60 * SR);
  let size = 2;
  while (size < x.length + irLength) size *= 2;
  const fft = createFft(size);
  const ar = new Float64Array(size);
  const ai = new Float64Array(size);
  const br = new Float64Array(size);
  const bi = new Float64Array(size);
  ar.set(x);
  for (let i = 0; i < irLength; i++) br[i] = gaussian(rng) * Math.exp((-6.91 * i) / (rt60 * SR));
  fft.forward(ar, ai);
  fft.forward(br, bi);
  for (let k = 0; k < size; k++) {
    const re = (ar[k] as number) * (br[k] as number) - (ai[k] as number) * (bi[k] as number);
    const im = (ar[k] as number) * (bi[k] as number) + (ai[k] as number) * (br[k] as number);
    ar[k] = re;
    ai[k] = -im;
  }
  fft.forward(ar, ai);
  const out = new Float32Array(x.length);
  for (let i = 0; i < out.length; i++) out[i] = (ar[i] as number) / size;
  return out;
}

/** Place a signal inside a longer recording with silence (or a little hiss) before and after, as a phone would catch it. */
function recorded(signal: Float32Array, leadSeconds: number, tailSeconds: number): Float32Array {
  const out = new Float32Array(signal.length + Math.round((leadSeconds + tailSeconds) * SR));
  out.set(signal, Math.round(leadSeconds * SR));
  const rng = createRng(99);
  for (let i = 0; i < out.length; i++) out[i] = (out[i] as number) + 1e-5 * gaussian(rng);
  return out;
}

describe("STIPA", () => {
  const signal = stipaSignal({ sampleRate: SR, seconds: 18, seed: 3 });

  it("reads close to 1 for the signal straight into the recorder", () => {
    const result = measureStipa(recorded(signal, 1.5, 2), SR);
    expect(result).not.toBeNull();
    expect(result!.sti).toBeGreaterThan(0.95);
    expect(result!.seconds).toBeGreaterThan(STIPA_MIN_SECONDS);
    for (const [a, b] of result!.depths) {
      expect(a).toBeGreaterThan(0.9);
      expect(b).toBeGreaterThan(0.9);
    }
  });

  it("reads about 0.5 when speech-shaped noise sits at the same level in every band", () => {
    // The same signal unmodulated with another seed has the same band levels, so each band's
    // speech-to-noise ratio is 0 dB: depth halves, the apparent ratio is 0 dB and the index 0.5.
    // Each is scaled to its own peak, so match their power before mixing.
    const noise = stipaSignal({ sampleRate: SR, seconds: 18, seed: 41, depth: 0 });
    const gain = rms(signal) / rms(noise);
    const mixed = signal.map((v, i) => v + (noise[i] as number) * gain);
    const result = measureStipa(recorded(mixed, 1, 1), SR);
    expect(result).not.toBeNull();
    expect(result!.sti).toBeGreaterThan(0.44);
    expect(result!.sti).toBeLessThan(0.56);
  });

  it("matches the modulation transfer formula in a reverberant room", () => {
    for (const rt60 of [0.6, 1.5]) {
      const wet = diffuseRoom(signal, rt60, 7);
      const result = measureStipa(recorded(wet, 1, 2), SR);
      const expected = sti({ rt60Seconds: STI_BANDS.map(() => rt60), snrDb: 60 });
      expect(result).not.toBeNull();
      expect(Math.abs(result!.sti - expected)).toBeLessThan(0.06);
    }
  });

  it("falls as the room gets more echoey", () => {
    const short = measureStipa(diffuseRoom(signal, 0.5, 5), SR)!.sti;
    const long = measureStipa(diffuseRoom(signal, 2.5, 5), SR)!.sti;
    expect(long).toBeLessThan(short - 0.15);
  });

  it("gives no reading for a recording too short to hold the slowest modulation", () => {
    expect(measureStipa(stipaSignal({ sampleRate: SR, seconds: 6, seed: 2 }), SR)).toBeNull();
  });

  it("gives no reading for silence", () => {
    expect(measureStipa(new Float32Array(SR * 20), SR)).toBeNull();
  });

  it("refuses a sample rate too low for the 8 kHz band", () => {
    expect(() => stipaSignal({ sampleRate: 16000, seconds: 10 })).toThrow();
    expect(measureStipa(new Float32Array(16000 * 20), 16000)).toBeNull();
  });
});
