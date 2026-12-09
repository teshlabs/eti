import { describe, expect, it } from "vitest";
import { testing } from "@eti/dsp";
import reference from "../fixtures/yamnet-reference.json";
import { MEL_BANDS, PATCH_FRAMES, createMelFrontend, logMelFrames, padWaveform, patchAt } from "./frontend";
import { createResampler } from "./resample";

/** The same formula as training/scripts/verify_yamnet.py, so the reference frames can be compared. */
function referenceSignal(): Float32Array {
  const n = Math.floor(reference.sampleRate * reference.seconds);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / reference.sampleRate;
    const sweep = 0.3 * Math.sin(2 * Math.PI * (200 * t + 150 * t * t));
    let voiced = 0;
    for (let k = 1; k < 8; k++) voiced += Math.sin(2 * Math.PI * 220 * k * t) / k;
    const gate = 0.5 * (1 + Math.sin(2 * Math.PI * 3 * t));
    out[i] = sweep + 0.25 * voiced * gate;
  }
  return out;
}

describe("log-mel front end", () => {
  const frames = logMelFrames(referenceSignal());

  it("makes the same number of frames and patches as Google's reference", () => {
    expect(frames.length).toBe(reference.logMelFrameCount);
    expect(Math.floor((frames.length - PATCH_FRAMES) / 48) + 1).toBe(reference.patchCount);
  });

  it("matches the reference log-mel values frame by frame", () => {
    for (const [index, expected] of Object.entries(reference.logMelFrames)) {
      const got = frames[Number(index)] as Float32Array;
      expect(got.length).toBe(MEL_BANDS);
      let worst = 0;
      expected.forEach((v, b) => {
        worst = Math.max(worst, Math.abs((got[b] as number) - v));
      });
      // Single-precision reference against double-precision here; a hundredth of a log unit is far below what matters.
      expect(worst, `frame ${index}`).toBeLessThan(0.01);
    }
  });

  it("gives the same frames however the samples arrive", () => {
    const signal = referenceSignal();
    const padded = padWaveform(signal);
    const streamed: Float32Array[] = [];
    const front = createMelFrontend();
    for (let at = 0; at < padded.length; at += 700) front.push(padded.subarray(at, Math.min(padded.length, at + 700)), (f) => streamed.push(f.slice()));
    expect(streamed.length).toBe(frames.length);
    expect(Math.abs((streamed[100] as Float32Array)[10]! - (frames[100] as Float32Array)[10]!)).toBeLessThan(1e-6);
  });

  it("puts a pure tone in the right mel band", () => {
    const tone = testing.sine({ sampleRate: 16000, durationSeconds: 1.2, frequency: 1000, amplitude: 0.5 });
    const f = logMelFrames(tone)[40] as Float32Array;
    const peak = f.indexOf(Math.max(...f));
    // 1 kHz sits about a third of the way up the 125 to 7500 Hz mel scale.
    expect(peak).toBeGreaterThan(18);
    expect(peak).toBeLessThan(28);
  });

  it("pads short audio to hold one whole patch", () => {
    expect(padWaveform(new Float32Array(1000)).length).toBe(15600);
    expect(logMelFrames(new Float32Array(1000)).length).toBe(96);
    const patch = patchAt(logMelFrames(new Float32Array(1000)), 0);
    expect(patch.length).toBe(96 * 64);
  });
});

describe("resampler", () => {
  const rms = (x: Float32Array): number => Math.sqrt(x.reduce((s, v) => s + v * v, 0) / x.length);

  it.each([48000, 44100, 32000, 22050])("keeps a 1 kHz tone at the right pitch and level from %i Hz", (rate) => {
    const input = testing.sine({ sampleRate: rate, durationSeconds: 1, frequency: 1000, amplitude: 0.5 });
    const out = createResampler(rate).push(input);
    expect(Math.abs(out.length - 16000)).toBeLessThan(80);
    const middle = out.slice(2000, 14000);
    expect(rms(middle)).toBeCloseTo(0.5 / Math.SQRT2, 2);
    // Pitch: count rising zero crossings over 12000 samples at 16 kHz = 0.75 s of a 1 kHz tone.
    let crossings = 0;
    for (let i = 1; i < middle.length; i++) if ((middle[i - 1] as number) < 0 && (middle[i] as number) >= 0) crossings++;
    expect(Math.abs(crossings - 750)).toBeLessThanOrEqual(1);
  });

  it("removes what 16 kHz cannot hold instead of folding it back down", () => {
    const input = testing.sine({ sampleRate: 48000, durationSeconds: 1, frequency: 11000, amplitude: 0.5 });
    const out = createResampler(48000).push(input);
    // 11 kHz would alias to 5 kHz at 16 kHz sampling; it must be gone, more than 60 dB below the input.
    expect(rms(out.slice(2000, 14000))).toBeLessThan(0.35 * 1e-3);
  });

  it("gives the same samples whatever the block size", () => {
    const input = testing.pinkNoise({ sampleRate: 48000, durationSeconds: 1, rms: 0.1 });
    const whole = createResampler(48000).push(input);
    const blocks = createResampler(48000);
    const parts: Float32Array[] = [];
    for (let at = 0; at < input.length; at += 128) parts.push(blocks.push(input.subarray(at, at + 128)));
    const joined = new Float32Array(parts.reduce((n, p) => n + p.length, 0));
    let o = 0;
    for (const p of parts) {
      joined.set(p, o);
      o += p.length;
    }
    expect(joined.length).toBe(whole.length);
    for (let i = 0; i < whole.length; i++) expect(joined[i]).toBeCloseTo(whole[i] as number, 6);
  });

  it("passes 16 kHz audio through unchanged", () => {
    const input = testing.sine({ sampleRate: 16000, durationSeconds: 0.1, frequency: 500 });
    expect(Array.from(createResampler(16000).push(input))).toEqual(Array.from(input));
  });

  it("refuses nonsense rates", () => {
    expect(() => createResampler(0)).toThrow(RangeError);
  });
});
