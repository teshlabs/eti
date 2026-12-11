import { createFft } from "../fft";
import { createRng, gaussian } from "./random";

/**
 * Synthetic instruments built from how the real ones are made, not from the spectrum an estimator
 * would like to find: a voice is a pulse train through moving resonances, a keyboard is decaying
 * partials that are slightly out of tune with each other, a bass is single plucked notes, a kick is
 * a falling sine and a click. They exist so balance tests can teach on one stretch of playing and
 * be tested on another, with a room and a crowd on top.
 */

export interface Take {
  sampleRate: number;
  seconds: number;
  seed: number;
}

const TAU = 2 * Math.PI;
const count = (t: Take): number => Math.round(t.sampleRate * t.seconds);

/** Formants (Hz) of five vowels, for a male-ish voice. */
const VOWELS: ReadonlyArray<readonly [number, number, number]> = [
  [800, 1200, 2500],
  [500, 1800, 2500],
  [300, 2300, 3000],
  [500, 900, 2400],
  [350, 700, 2300],
];

/** A two-pole resonator: the formant filter of a vocal tract section, with its frequency free to move. */
function resonate(x: number, state: { y1: number; y2: number }, hz: number, bandwidth: number, sr: number): number {
  const r = Math.exp((-Math.PI * bandwidth) / sr);
  const a1 = 2 * r * Math.cos((TAU * hz) / sr);
  const a2 = -r * r;
  const y = (1 - r) * x + a1 * state.y1 + a2 * state.y2;
  state.y2 = state.y1;
  state.y1 = y;
  return y;
}

/** Syllables of one vowel each, 0.3 to 0.7 s, with pitch between 100 and 250 Hz moving through each, and 0.1 to 0.35 s gaps. */
export function voice(take: Take): Float32Array {
  const rng = createRng(take.seed);
  const sr = take.sampleRate;
  const out = new Float32Array(count(take));
  const tract = [{ y1: 0, y2: 0 }, { y1: 0, y2: 0 }, { y1: 0, y2: 0 }];
  let t = 0;
  let phase = 0;
  let from = VOWELS[Math.floor(rng() * 5)] as readonly [number, number, number];
  while (t < take.seconds) {
    const len = 0.3 + 0.4 * rng();
    const to = VOWELS[Math.floor(rng() * 5)] as readonly [number, number, number];
    const f0a = 100 + 150 * rng();
    const f0b = 100 + 150 * rng();
    const n = Math.round(len * sr);
    const start = Math.round(t * sr);
    for (let i = 0; i < n && start + i < out.length; i++) {
      const u = i / n;
      const f0 = f0a + (f0b - f0a) * u;
      phase += f0 / sr;
      let pulse = 0;
      if (phase >= 1) {
        phase -= 1;
        pulse = 1;
      }
      // A little breath, and a syllable envelope that rises and falls.
      const source = pulse * 30 + 0.02 * gaussian(rng);
      let y = 0;
      for (let k = 0; k < 3; k++) {
        const hz = (from[k] as number) + ((to[k] as number) - (from[k] as number)) * u;
        y += resonate(source, tract[k] as { y1: number; y2: number }, hz, 80 + 60 * k, sr) * (k === 0 ? 1 : k === 1 ? 0.6 : 0.3);
      }
      out[start + i] = y * Math.sin(Math.PI * u) ** 0.5;
    }
    from = to;
    t += len + 0.1 + 0.25 * rng();
  }
  return out;
}

export type KeysPatch = "piano" | "pad" | "organ";

/** Chords of three or four notes, each held 1.5 s, with partials that are slightly stretched (piano), detuned in pairs (pad) or steady drawbars (organ). */
export function keys(take: Take, patch: KeysPatch): Float32Array {
  const rng = createRng(take.seed);
  const sr = take.sampleRate;
  const out = new Float32Array(count(take));
  for (let start = 0; start < take.seconds; start += 1.5) {
    const notes = 3 + Math.floor(rng() * 2);
    const root = 48 + Math.floor(rng() * 24);
    for (let nIndex = 0; nIndex < notes; nIndex++) {
      const midi = root + [0, 4, 7, 12][nIndex]!;
      const f0 = 440 * Math.pow(2, (midi - 69) / 12);
      const first = Math.round(start * sr);
      const length = Math.min(out.length - first, Math.round(1.5 * sr));
      const partials = patch === "organ" ? [1, 2, 3, 4, 6, 8] : Array.from({ length: patch === "piano" ? 14 : 10 }, (_, h) => h + 1);
      for (const h of partials) {
        const b = patch === "piano" ? 0.0004 : 0;
        const f = h * f0 * Math.sqrt(1 + b * h * h);
        if (f > sr / 2.4) continue;
        const detune = patch === "pad" ? [1, 1.004] : [1];
        const amp = patch === "organ" ? 0.5 : patch === "piano" ? 1 / h : 1 / Math.sqrt(h);
        const ph = TAU * rng();
        for (const d of detune) {
          for (let i = 0; i < length; i++) {
            const tt = i / sr;
            const env = patch === "piano" ? Math.exp(-tt / (1.2 / (1 + 0.4 * h))) : patch === "pad" ? Math.min(1, tt / 0.4) * Math.min(1, (1.5 - tt) / 0.3) : Math.min(1, tt / 0.02) * Math.min(1, (1.5 - tt) / 0.05);
            out[first + i] = (out[first + i] as number) + amp * 0.2 * env * Math.sin(TAU * f * d * tt + ph);
          }
        }
      }
    }
  }
  return out;
}

/** Single plucked notes from 41 to 200 Hz, 0.5 to 1 s each. */
export function bass(take: Take): Float32Array {
  const rng = createRng(take.seed);
  const sr = take.sampleRate;
  const out = new Float32Array(count(take));
  let t = 0;
  while (t < take.seconds) {
    const len = 0.5 + 0.5 * rng();
    const f0 = 41 * Math.pow(200 / 41, rng());
    const start = Math.round(t * sr);
    const n = Math.min(out.length - start, Math.round(len * sr));
    for (let i = 0; i < n; i++) {
      const tt = i / sr;
      let y = 0;
      for (let h = 1; h <= 6; h++) y += (Math.sin(TAU * f0 * h * tt) / (h * h)) * Math.exp(-tt / (0.5 / (1 + 0.3 * h)));
      out[start + i] = y * Math.min(1, tt / 0.005);
    }
    t += len;
  }
  return out;
}

/** A kick every half second: a sine falling from 60 to 50 Hz, with a short click. */
export function kick(take: Take): Float32Array {
  const rng = createRng(take.seed);
  const sr = take.sampleRate;
  const out = new Float32Array(count(take));
  for (let t = 0.1; t < take.seconds - 0.4; t += 0.5) {
    const start = Math.round(t * sr);
    let phase = 0;
    for (let i = 0; i < 0.35 * sr; i++) {
      const tt = i / sr;
      phase += (50 + 10 * Math.exp(-tt / 0.03)) / sr;
      out[start + i] = (out[start + i] as number) + Math.sin(TAU * phase) * Math.exp(-tt / 0.12);
    }
    for (let i = 0; i < 0.005 * sr; i++) out[start + i] = (out[start + i] as number) + 0.3 * gaussian(rng) * (1 - i / (0.005 * sr));
  }
  return out;
}

/** The sound of a room: the signal convolved with noise that dies away by 60 dB in `rt60Seconds`. Each seed is another seat for the source. */
export function inRoom(x: Float32Array, sampleRate: number, rt60Seconds: number, seed: number): Float32Array {
  const rng = createRng(seed);
  const irLength = Math.round(1.2 * rt60Seconds * sampleRate);
  const ir = new Float64Array(irLength);
  ir[0] = 1;
  for (let i = 1; i < irLength; i++) ir[i] = gaussian(rng) * Math.exp((-6.91 * i) / (rt60Seconds * sampleRate)) * 0.3;
  let size = 2;
  while (size < x.length + irLength) size *= 2;
  const fft = createFft(size);
  const ar = new Float64Array(size);
  const ai = new Float64Array(size);
  const br = new Float64Array(size);
  const bi = new Float64Array(size);
  ar.set(x);
  br.set(ir);
  fft.forward(ar, ai);
  fft.forward(br, bi);
  // Multiply, then invert by transforming the conjugate.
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

/** Scale a signal so that its RMS is `db` dBFS. */
export function atLevel(x: Float32Array, db: number): Float32Array {
  let sum = 0;
  for (const v of x) sum += v * v;
  const rms = Math.sqrt(sum / Math.max(1, x.length));
  const g = rms > 0 ? Math.pow(10, db / 20) / rms : 0;
  return x.map((v) => v * g);
}

export function addInto(target: Float32Array, source: Float32Array, gain = 1): void {
  for (let i = 0; i < target.length; i++) target[i] = (target[i] as number) + (source[i] as number) * gain;
}
