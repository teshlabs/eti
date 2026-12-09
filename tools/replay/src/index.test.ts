import { describe, expect, it } from "vitest";
import { createPlaceholderEngine } from "@eti/engine";
import { testing } from "@eti/dsp";
import { parseWav, replay, toMono, writeWav16 } from "./index";

const SR = 48000;

describe("wav", () => {
  it("round-trips 16-bit samples within one step", () => {
    const x = testing.sine({ sampleRate: SR, durationSeconds: 0.1, frequency: 440, amplitude: 0.8 });
    const wav = parseWav(writeWav16(x, SR));
    expect(wav.sampleRate).toBe(SR);
    expect(wav.channels).toHaveLength(1);
    const y = wav.channels[0] as Float32Array;
    expect(y.length).toBe(x.length);
    for (let i = 0; i < x.length; i += 97) expect(y[i]).toBeCloseTo(x[i] as number, 3);
  });

  it("averages stereo to mono", () => {
    const mono = toMono({ sampleRate: SR, channels: [new Float32Array([1, 0]), new Float32Array([0, 0])] });
    expect(Array.from(mono)).toEqual([0.5, 0]);
  });

  it("rejects a file that is not a WAV", () => {
    expect(() => parseWav(new Uint8Array(64))).toThrow("Not a WAV file");
  });

  it("skips unknown chunks before the data", () => {
    const base = writeWav16(new Float32Array([0.5, -0.5]), SR);
    const extra = new Uint8Array([...new TextEncoder().encode("LIST"), 3, 0, 0, 0, 1, 2, 3, 0]);
    const spliced = new Uint8Array([...base.subarray(0, 36), ...extra, ...base.subarray(36)]);
    const y = parseWav(spliced).channels[0] as Float32Array;
    expect(y[0]).toBeCloseTo(0.5, 3);
    expect(y[1]).toBeCloseTo(-0.5, 3);
  });
});

describe("replay", () => {
  const x = testing.sine({ sampleRate: SR, durationSeconds: 1.005, frequency: 1000, amplitude: 0.5 });
  const result = replay(x, createPlaceholderEngine(SR), 480);

  it("feeds every sample once, with a short last block", () => {
    expect(result.reports.reduce((n, r) => n + r.samples, 0)).toBe(x.length);
    expect(result.reports.at(-1)?.samples).toBe(x.length % 480);
  });

  it("stamps blocks every 10 ms", () => {
    expect(result.reports[1]?.timeSeconds).toBeCloseTo(0.01, 9);
    expect(result.reports[100]?.timeSeconds).toBeCloseTo(1.0, 9);
  });

  it("reports the known level of the signal", () => {
    // Amplitude 0.5 sine: RMS 0.3536, which is -9.03 dBFS.
    expect(result.reports[10]?.rmsDbfs).toBeCloseTo(-9.03, 1);
  });

  it("rejects a bad block size", () => {
    expect(() => replay(x, createPlaceholderEngine(SR), 0)).toThrow(RangeError);
  });
});
