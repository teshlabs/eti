// Runs on the audio thread. It does as little as possible: mix to mono and hand the
// samples to the page in big blocks, where they are written to storage.
export {};

declare class AudioWorkletProcessor {
  readonly port: MessagePort;
  constructor();
}
declare function registerProcessor(name: string, processor: new () => AudioWorkletProcessor): void;

const BLOCK = 4096;

class RecorderProcessor extends AudioWorkletProcessor {
  private buffer = new Float32Array(BLOCK);
  private filled = 0;

  constructor() {
    super();
    // On stop the page asks for whatever is left, so the end of the recording is not cut off.
    this.port.onmessage = () => {
      this.port.postMessage(this.buffer.slice(0, this.filled).buffer);
      this.filled = 0;
    };
  }

  process(inputs: Float32Array[][]): boolean {
    const channels = inputs[0];
    const first = channels?.[0];
    if (!channels || !first) return true;
    for (let i = 0; i < first.length; i++) {
      let v = first[i] as number;
      // A stereo input is averaged, as the replay tool does with stereo files.
      for (let c = 1; c < channels.length; c++) v += (channels[c] as Float32Array)[i] as number;
      this.buffer[this.filled++] = v / channels.length;
      if (this.filled === BLOCK) {
        this.port.postMessage(this.buffer.buffer, [this.buffer.buffer]);
        this.buffer = new Float32Array(BLOCK);
        this.filled = 0;
      }
    }
    return true;
  }
}

registerProcessor("eti-recorder", RecorderProcessor);
