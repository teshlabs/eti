/** Minimal WAV reader and writer: enough to replay recorded services and test files. */

export interface WavData {
  sampleRate: number;
  /** One array per channel, samples in -1 to 1. */
  channels: Float32Array[];
}

const FORMAT_PCM = 1;
const FORMAT_FLOAT = 3;
const FORMAT_EXTENSIBLE = 0xfffe;

export function parseWav(bytes: Uint8Array): WavData {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tag = (offset: number): string =>
    String.fromCharCode(...bytes.subarray(offset, offset + 4));
  if (bytes.byteLength < 12 || tag(0) !== "RIFF" || tag(8) !== "WAVE") {
    throw new Error("Not a WAV file");
  }

  let format = 0;
  let channelCount = 0;
  let sampleRate = 0;
  let bits = 0;
  let dataStart = -1;
  let dataLength = 0;

  let offset = 12;
  while (offset + 8 <= bytes.byteLength) {
    const id = tag(offset);
    const size = view.getUint32(offset + 4, true);
    const body = offset + 8;
    if (id === "fmt ") {
      format = view.getUint16(body, true);
      channelCount = view.getUint16(body + 2, true);
      sampleRate = view.getUint32(body + 4, true);
      bits = view.getUint16(body + 14, true);
      if (format === FORMAT_EXTENSIBLE && size >= 26) format = view.getUint16(body + 24, true);
    } else if (id === "data") {
      dataStart = body;
      // A streaming recorder may leave a wrong size; never read past the file.
      dataLength = Math.min(size, bytes.byteLength - body);
      break;
    }
    // Chunks are padded to an even length.
    offset = body + size + (size % 2);
  }

  if (channelCount === 0 || dataStart < 0) throw new Error("WAV is missing its fmt or data chunk");
  const supported =
    (format === FORMAT_PCM && (bits === 16 || bits === 24 || bits === 32)) ||
    (format === FORMAT_FLOAT && bits === 32);
  if (!supported) throw new Error(`Unsupported WAV format ${format} at ${bits} bits`);

  const bytesPerSample = bits / 8;
  const frames = Math.floor(dataLength / (bytesPerSample * channelCount));
  const channels = Array.from({ length: channelCount }, () => new Float32Array(frames));
  for (let frame = 0; frame < frames; frame++) {
    for (let ch = 0; ch < channelCount; ch++) {
      const at = dataStart + (frame * channelCount + ch) * bytesPerSample;
      let value: number;
      if (format === FORMAT_FLOAT) value = view.getFloat32(at, true);
      else if (bits === 16) value = view.getInt16(at, true) / 32768;
      else if (bits === 24) value = ((view.getUint8(at + 2) << 24) | (view.getUint16(at, true) << 8)) / 2147483648;
      else value = view.getInt32(at, true) / 2147483648;
      (channels[ch] as Float32Array)[frame] = value;
    }
  }
  return { sampleRate, channels };
}

/** Mono mix: the phone listens with one mic, so stereo files are averaged. */
export function toMono(wav: WavData): Float32Array {
  const [first, ...rest] = wav.channels;
  if (!first) return new Float32Array(0);
  if (rest.length === 0) return first;
  const out = new Float32Array(first.length);
  for (let i = 0; i < out.length; i++) {
    let sum = first[i] ?? 0;
    for (const ch of rest) sum += ch[i] ?? 0;
    out[i] = sum / wav.channels.length;
  }
  return out;
}

/** 16-bit PCM mono writer, used to make test files. */
export function writeWav16(samples: Float32Array, sampleRate: number): Uint8Array {
  const dataBytes = samples.length * 2;
  const out = new Uint8Array(44 + dataBytes);
  const view = new DataView(out.buffer);
  const put = (offset: number, text: string): void => {
    for (let i = 0; i < text.length; i++) out[offset + i] = text.charCodeAt(i);
  };
  put(0, "RIFF");
  view.setUint32(4, 36 + dataBytes, true);
  put(8, "WAVE");
  put(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, FORMAT_PCM, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  put(36, "data");
  view.setUint32(40, dataBytes, true);
  for (let i = 0; i < samples.length; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i] ?? 0));
    view.setInt16(44 + i * 2, Math.round(clamped * 32767), true);
  }
  return out;
}
