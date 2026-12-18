import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { hopEnergies } from "./align";
import { parseWav } from "./wav";
import { energyReader, fileEnergies, wavLayout } from "./wav-stream";

/** A 24-bit multichannel WAV, as the XR18's USB recording comes out of a DAW. */
function wav24(channels: Float32Array[], sampleRate: number): Uint8Array {
  const frames = channels[0]!.length;
  const block = 3 * channels.length;
  const out = new Uint8Array(44 + frames * block);
  const view = new DataView(out.buffer);
  const put = (at: number, text: string) => [...text].forEach((c, i) => (out[at + i] = c.charCodeAt(0)));
  put(0, "RIFF");
  view.setUint32(4, 36 + frames * block, true);
  put(8, "WAVE");
  put(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channels.length, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * block, true);
  view.setUint16(32, block, true);
  view.setUint16(34, 24, true);
  put(36, "data");
  view.setUint32(40, frames * block, true);
  for (let f = 0; f < frames; f++)
    for (let ch = 0; ch < channels.length; ch++) {
      const v = Math.round(Math.max(-1, Math.min(0.9999, channels[ch]![f]!)) * 8388607);
      const at = 44 + f * block + ch * 3;
      view.setUint8(at, v & 0xff);
      view.setUint8(at + 1, (v >> 8) & 0xff);
      view.setUint8(at + 2, (v >> 16) & 0xff);
    }
  return out;
}

const rate = 8000;
const channels = [0.5, 0.05, 0.25].map((amp, k) => Float32Array.from({ length: rate * 3 + 37 }, (_, i) => amp * Math.sin((2 * Math.PI * (200 + 100 * k) * i) / rate) * (i > rate ? 1 : 0.1)));
const bytes = wav24(channels, rate);

describe("streamed hop energies", () => {
  it("match the whole-file reader on a 24-bit three-channel file, whatever the piece sizes", () => {
    const whole = parseWav(bytes);
    const reader = energyReader(wavLayout(bytes.subarray(0, 4096), bytes.length));
    // Pieces that split frames and samples mid-way.
    for (let at = 44, size = 1; at < bytes.length; at += size, size = (size * 7 + 3) % 5003 || 1) reader.push(bytes.subarray(at, Math.min(bytes.length, at + size)));
    const streamed = reader.result();
    expect(streamed.sampleRate).toBe(rate);
    expect(streamed.channels).toHaveLength(3);
    for (let ch = 0; ch < 3; ch++) {
      const expected = hopEnergies(whole.channels[ch]!, rate);
      expect(streamed.channels[ch]!.length).toBe(expected.length);
      for (let h = 0; h < expected.length; h += 7) expect(streamed.channels[ch]![h]).toBeCloseTo(expected[h]!, 9);
    }
  });

  it("reads a file from disk the same way", () => {
    const dir = mkdtempSync(join(tmpdir(), "eti-stream-"));
    try {
      const path = join(dir, "desk.wav");
      writeFileSync(path, bytes);
      const fromDisk = fileEnergies(path, bytes.length);
      expect(fromDisk.channels[2]![150]).toBeCloseTo(hopEnergies(parseWav(bytes).channels[2]!, rate)[150]!, 9);
    } finally {
      rmSync(dir, { recursive: true });
    }
  });

  it("refuses a file that is not a WAV", () => {
    expect(() => wavLayout(new TextEncoder().encode("not a wav file at all"), 21)).toThrow("Not a WAV file");
  });
});
