import { createCascade, highpassSection, lowpassSection, testing } from "@eti/dsp";

/**
 * How a phone in the seats hears a recording: as it was recorded, out of a small speaker into a small
 * room (how Daniel tests: a phone playing Spotify), or through a church PA into a big room with people
 * under it.
 */

export type Condition = "recorded" | "small-speaker" | "church";
export const CONDITIONS: readonly Condition[] = ["recorded", "small-speaker", "church"];

function filtered(x: Float32Array, sections: ReturnType<typeof highpassSection>[]): Float32Array {
  const out = new Float32Array(x.length);
  createCascade(sections).process(x, out);
  return out;
}

function drive(x: Float32Array, db: number): Float32Array {
  let peak = 0;
  for (const v of x) peak = Math.max(peak, Math.abs(v));
  const g = peak > 0 ? Math.pow(10, db / 20) / peak : 0;
  const y = x.map((v) => Math.tanh(v * g));
  let out = 0;
  for (const v of y) out = Math.max(out, Math.abs(v));
  return y.map((v) => (out > 0 ? (v / out) * peak : 0));
}

function withNoise(x: Float32Array, rate: number, belowDb: number, seed: number): Float32Array {
  const rms = testing.rms(x);
  const noise = testing.pinkNoise({ sampleRate: rate, durationSeconds: x.length / rate, rms: rms * Math.pow(10, -belowDb / 20), seed });
  const out = Float32Array.from(x);
  testing.addInto(out, noise.subarray(0, out.length));
  return out;
}

/** The song as a phone in the seats would hear it under each condition. Deterministic for a seed. */
export function heardUnder(condition: Condition, x: Float32Array, rate: number, seed: number): Float32Array {
  if (condition === "recorded") return x;
  if (condition === "small-speaker") {
    // A phone or Bluetooth speaker: nothing under 250 Hz, a narrow top, the amplifier pushed.
    let y = filtered(x, [highpassSection(250, rate), highpassSection(250, rate), highpassSection(250, rate), highpassSection(250, rate), lowpassSection(9000, rate), lowpassSection(9000, rate)]);
    y = drive(y, 6);
    y = testing.inRoom(y, rate, 0.5, seed);
    return withNoise(y, rate, 30, seed + 1);
  }
  // A church PA into a big room, people under it, a phone microphone.
  let y = filtered(x, [highpassSection(70, rate), highpassSection(70, rate), lowpassSection(14000, rate), lowpassSection(14000, rate)]);
  y = drive(y, 3);
  y = testing.inRoom(y, rate, 1.5, seed);
  y = withNoise(y, rate, 22, seed + 1);
  return filtered(y, [highpassSection(120, rate), lowpassSection(10000, rate)]);
}
