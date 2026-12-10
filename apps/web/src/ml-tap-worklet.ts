// Hands the raw microphone samples to the recognition worker. It does no work of its own:
// the audio thread must never wait on the model, so it only batches and forwards.
export {};

declare class AudioWorkletProcessor {
  readonly port: MessagePort;
  constructor();
}
declare function registerProcessor(name: string, processor: new () => AudioWorkletProcessor): void;
declare const sampleRate: number;

class MlTap extends AudioWorkletProcessor {
  private audio: MessagePort | null = null;
  // About a tenth of a second per message keeps the message rate low without adding delay worth noticing.
  private readonly chunk = Math.round(sampleRate / 10);
  private buffer = new Float32Array(this.chunk);
  private filled = 0;

  constructor() {
    super();
    this.port.onmessage = (event: MessageEvent<{ port: MessagePort }>) => {
      this.audio = event.data.port;
    };
  }

  process(inputs: Float32Array[][]): boolean {
    const channels = inputs[0];
    const first = channels?.[0];
    if (!channels || !first || !this.audio) return true;
    for (let i = 0; i < first.length; i++) {
      let v = first[i] as number;
      for (let c = 1; c < channels.length; c++) v += (channels[c] as Float32Array)[i] as number;
      this.buffer[this.filled++] = v / channels.length;
      if (this.filled === this.chunk) {
        const out = this.buffer;
        this.audio.postMessage(out, [out.buffer]);
        this.buffer = new Float32Array(this.chunk);
        this.filled = 0;
      }
    }
    return true;
  }
}

registerProcessor("eti-ml-tap", MlTap);
