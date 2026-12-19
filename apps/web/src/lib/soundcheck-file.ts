import { floatToInt16, wavHeader, WAV_HEADER_BYTES } from "./wav-encode";
import { toneFile } from "./soundcheck-flow";

/** The three passes and the speech test as one WAV file, so a laptop or second phone can play them while this phone listens in the seats. */
export function soundcheckWav(sampleRate = 48000): { bytes: Uint8Array; seconds: number } {
  const { signal } = toneFile(sampleRate);
  const pcm = floatToInt16(signal);
  const bytes = new Uint8Array(WAV_HEADER_BYTES + pcm.byteLength);
  bytes.set(wavHeader(sampleRate, pcm.length), 0);
  bytes.set(new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength), WAV_HEADER_BYTES);
  return { bytes, seconds: signal.length / sampleRate };
}
