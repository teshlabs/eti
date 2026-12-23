import { createRealFft } from "@eti/dsp";
import type { OrtLike } from "./runner";

/**
 * The light splitter on the phone: how loud each of six parts is in the room, the moment, and how many
 * voices sing, from the last few seconds of sound. The model (training/eti_training/splitter.py,
 * PhoneSplitter) takes the power spectrum and does everything else inside, so this side only has to
 * frame and transform the audio exactly as training did: 16 kHz, a 1024-point periodic Hann window, a
 * 256-sample hop, and the squared magnitude of every bin.
 */

export const SPLITTER_RATE = 16000;
export const SPLITTER_FFT = 1024;
export const SPLITTER_HOP = 256;
export const SPLITTER_BINS = SPLITTER_FFT / 2 + 1;
/** Seconds of sound one reading covers. */
export const SPLITTER_WINDOW_SECONDS = 5;
export const SPLITTER_PARTS = ["voice", "keys", "guitar", "drums", "bass", "other"] as const;
export type SplitterPart = (typeof SPLITTER_PARTS)[number];
export const SPLITTER_MOMENTS = ["worship", "praise", "choir", "speaking", "solo-keys"] as const;
export type SplitterMoment = (typeof SPLITTER_MOMENTS)[number];
export const SPLITTER_VOICES = ["none", "one", "few", "many"] as const;
export type SplitterVoices = (typeof SPLITTER_VOICES)[number];

/** Frames that fit in `samples` samples. */
export function splitterFrames(samples: number): number {
  return samples < SPLITTER_FFT ? 0 : 1 + Math.floor((samples - SPLITTER_FFT) / SPLITTER_HOP);
}

const WINDOW = (() => {
  // numpy's np.hanning(N + 1)[:-1]: the periodic Hann window training used.
  const w = new Float64Array(SPLITTER_FFT);
  for (let n = 0; n < SPLITTER_FFT; n++) w[n] = 0.5 - 0.5 * Math.cos((2 * Math.PI * n) / SPLITTER_FFT);
  return w;
})();

/** Power spectrum frames of 16 kHz audio, laid out bin by bin: out[bin * frames + frame], as the model's [1, 513, frames] input. */
export function splitterPower(audio: Float32Array): { power: Float32Array; frames: number } {
  const frames = splitterFrames(audio.length);
  const power = new Float32Array(SPLITTER_BINS * frames);
  const fft = createRealFft(SPLITTER_FFT);
  const frame = new Float64Array(SPLITTER_FFT);
  const re = new Float64Array(SPLITTER_BINS);
  const im = new Float64Array(SPLITTER_BINS);
  for (let f = 0; f < frames; f++) {
    const start = f * SPLITTER_HOP;
    for (let n = 0; n < SPLITTER_FFT; n++) frame[n] = (audio[start + n] as number) * (WINDOW[n] as number);
    fft.forward(frame, re, im);
    for (let k = 0; k < SPLITTER_BINS; k++) power[k * frames + f] = (re[k] as number) ** 2 + (im[k] as number) ** 2;
  }
  return { power, frames };
}

export interface SplitterReading {
  /** Each part's level in the room, dB, on a scale shared by the parts of this reading only. */
  levelsDb: Record<SplitterPart, number>;
  /** Everything else in the room: the crowd, fans, people singing along. Same scale. */
  restDb: number;
  moment: Record<SplitterMoment, number>;
  voices: Record<SplitterVoices, number>;
}

export interface SplitterRunner {
  read(audio16k: Float32Array): Promise<SplitterReading | null>;
  dispose(): Promise<void>;
}

export async function createSplitterRunner(ort: OrtLike, model: Uint8Array): Promise<SplitterRunner> {
  const session = await ort.InferenceSession.create(model, { executionProviders: ["wasm"], graphOptimizationLevel: "all" });
  return {
    async read(audio16k) {
      const { power, frames } = splitterPower(audio16k);
      // The network halves the time axis three times; fewer frames than this hold no useful reading.
      if (frames < 64) return null;
      const out = await session.run({ power: new ort.Tensor("float32", power, [1, SPLITTER_BINS, frames]) });
      const levels = out["levels_db"]?.data;
      const moment = out["moment"]?.data;
      const voices = out["voices"]?.data;
      if (!(levels instanceof Float32Array) || !(moment instanceof Float32Array) || !(voices instanceof Float32Array)) throw new Error("The splitter did not return levels, moment and voices");
      return readingFrom(levels, moment, voices);
    },
    dispose: () => session.release(),
  };
}

export function readingFrom(levels: Float32Array, moment: Float32Array, voices: Float32Array): SplitterReading {
  const levelsDb = Object.fromEntries(SPLITTER_PARTS.map((p, i) => [p, levels[i] as number])) as Record<SplitterPart, number>;
  return {
    levelsDb,
    restDb: levels[SPLITTER_PARTS.length] as number,
    moment: Object.fromEntries(SPLITTER_MOMENTS.map((m, i) => [m, moment[i] as number])) as Record<SplitterMoment, number>,
    voices: Object.fromEntries(SPLITTER_VOICES.map((v, i) => [v, voices[i] as number])) as Record<SplitterVoices, number>,
  };
}

/**
 * Whether a part plays, from how far it sits under the whole room: a part more than 30 dB under it is
 * not heard over the rest. The same floor training used to count a part as playing.
 */
export const PLAYING_FLOOR_DB = -30;

export function roomDb(reading: SplitterReading): number {
  let p = Math.pow(10, reading.restDb / 10);
  for (const part of SPLITTER_PARTS) p += Math.pow(10, reading.levelsDb[part] / 10);
  return 10 * Math.log10(p);
}
