import { closeSync, openSync, readSync } from "node:fs";
import { HOP_SECONDS } from "./align";

/**
 * Reads a WAV from disk a piece at a time and keeps only each channel's hop energies (mean square
 * per 10 ms). An XR18 service multitrack is 18 channels for two hours, about 19 GB at 24 bits,
 * which cannot be loaded whole; its hop energies are about 100 MB.
 */

export interface WavLayout {
  sampleRate: number;
  channelCount: number;
  bits: number;
  float: boolean;
  dataStart: number;
  dataLength: number;
}

/** The format and where the samples are, from the first bytes of a file. */
export function wavLayout(head: Uint8Array, fileLength: number): WavLayout {
  const view = new DataView(head.buffer, head.byteOffset, head.byteLength);
  const tag = (at: number): string => String.fromCharCode(...head.subarray(at, at + 4));
  if (head.byteLength < 12 || tag(0) !== "RIFF" || tag(8) !== "WAVE") throw new Error("Not a WAV file");
  let at = 12;
  let format = 0;
  let channelCount = 0;
  let sampleRate = 0;
  let bits = 0;
  while (at + 8 <= head.byteLength) {
    const id = tag(at);
    const size = view.getUint32(at + 4, true);
    const body = at + 8;
    if (id === "fmt ") {
      format = view.getUint16(body, true);
      channelCount = view.getUint16(body + 2, true);
      sampleRate = view.getUint32(body + 4, true);
      bits = view.getUint16(body + 14, true);
      if (format === 0xfffe && size >= 26) format = view.getUint16(body + 24, true);
    } else if (id === "data") {
      if (channelCount === 0) break;
      // Recorders that stream to disk (or pass 4 GB) can leave a wrong size; trust the file's length.
      const declared = size === 0 || size === 0xffffffff ? Infinity : size;
      const ok = (format === 1 && (bits === 16 || bits === 24 || bits === 32)) || (format === 3 && bits === 32);
      if (!ok) throw new Error(`Unsupported WAV format ${format} at ${bits} bits`);
      return { sampleRate, channelCount, bits, float: format === 3, dataStart: body, dataLength: Math.min(declared, fileLength - body) };
    }
    at = body + size + (size % 2);
  }
  throw new Error("WAV is missing its fmt or data chunk within the first 64 KB");
}

export interface FileEnergies {
  sampleRate: number;
  /** One array of hop energies per channel. */
  channels: Float64Array[];
}

/** Hop energies of every channel of a WAV, from bytes handed over in pieces of any size. */
export function energyReader(layout: WavLayout, hopSeconds = HOP_SECONDS) {
  const bytesPerSample = layout.bits / 8;
  const frameBytes = bytesPerSample * layout.channelCount;
  const hop = Math.max(1, Math.round(layout.sampleRate * hopSeconds));
  const frames = Math.floor(layout.dataLength / frameBytes);
  const channels = Array.from({ length: layout.channelCount }, () => new Float64Array(Math.floor(frames / hop)));
  const sums = new Float64Array(layout.channelCount);
  let frame = 0;
  let carry = new Uint8Array(0);

  const sample = (view: DataView, at: number): number => {
    if (layout.float) return view.getFloat32(at, true);
    if (layout.bits === 16) return view.getInt16(at, true) / 32768;
    if (layout.bits === 32) return view.getInt32(at, true) / 2147483648;
    const v = view.getUint8(at) | (view.getUint8(at + 1) << 8) | (view.getInt8(at + 2) << 16);
    return v / 8388608;
  };

  return {
    push(piece: Uint8Array): void {
      const bytes = carry.length ? new Uint8Array(carry.length + piece.length) : piece;
      if (carry.length) {
        bytes.set(carry);
        bytes.set(piece, carry.length);
      }
      const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      const whole = Math.floor(bytes.length / frameBytes);
      for (let f = 0; f < whole && frame < frames; f++, frame++) {
        for (let ch = 0; ch < layout.channelCount; ch++) {
          const v = sample(view, f * frameBytes + ch * bytesPerSample);
          sums[ch] = (sums[ch] as number) + v * v;
        }
        if ((frame + 1) % hop === 0) {
          const h = (frame + 1) / hop - 1;
          for (let ch = 0; ch < layout.channelCount; ch++) {
            const out = channels[ch] as Float64Array;
            if (h < out.length) out[h] = (sums[ch] as number) / hop;
            sums[ch] = 0;
          }
        }
      }
      carry = bytes.slice(whole * frameBytes);
    },
    result(): FileEnergies {
      return { sampleRate: layout.sampleRate, channels };
    },
  };
}

/** Hop energies of every channel of a WAV file on disk. */
export function fileEnergies(path: string, fileLength: number, hopSeconds = HOP_SECONDS): FileEnergies {
  const fd = openSync(path, "r");
  try {
    const head = new Uint8Array(Math.min(65536, fileLength));
    readSync(fd, head, 0, head.length, 0);
    const layout = wavLayout(head, fileLength);
    const reader = energyReader(layout, hopSeconds);
    const piece = new Uint8Array(8 * 1024 * 1024);
    let position = layout.dataStart;
    const end = layout.dataStart + layout.dataLength;
    while (position < end) {
      const read = readSync(fd, piece, 0, Math.min(piece.length, end - position), position);
      if (read <= 0) break;
      reader.push(piece.subarray(0, read));
      position += read;
    }
    return reader.result();
  } finally {
    closeSync(fd);
  }
}
