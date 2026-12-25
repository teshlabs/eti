// Runs the measuring engine on the audio thread. It owns no UI: it takes samples in and
// posts a snapshot of every meter ten times a second.
import { createAnalysisPipeline, type AnalysisFrame } from "@eti/engine";
// The worklet is its own script, so the model adds nothing to what the first screen waits for.
import ringModel from "../../../packages/dsp/src/feedback/ring-model.json";
export {};

declare class AudioWorkletProcessor {
  readonly port: MessagePort;
  constructor();
}
declare function registerProcessor(name: string, processor: new () => AudioWorkletProcessor): void;
declare const sampleRate: number;

export interface DspMessage {
  type: "frame";
  frame: AnalysisFrame;
}

const FRAME_SECONDS = 0.1;

class DspProcessor extends AudioWorkletProcessor {
  private readonly pipeline = createAnalysisPipeline({ sampleRate, ringModel });
  private readonly mono = new Float32Array(128);
  private sinceFrame = 0;
  private readonly frameEvery = Math.round(sampleRate * FRAME_SECONDS);

  constructor() {
    super();
    this.port.onmessage = () => this.pipeline.reset();
  }

  process(inputs: Float32Array[][]): boolean {
    const channels = inputs[0];
    const first = channels?.[0];
    if (!channels || !first) return true;
    const n = first.length;
    // The renderer normally hands over 128 samples; guard in case it ever does not.
    const block = n === this.mono.length ? this.mono : new Float32Array(n);
    for (let i = 0; i < n; i++) {
      let v = first[i] as number;
      for (let c = 1; c < channels.length; c++) v += (channels[c] as Float32Array)[i] as number;
      block[i] = v / channels.length;
    }
    this.pipeline.push(block);
    this.sinceFrame += n;
    if (this.sinceFrame >= this.frameEvery) {
      this.sinceFrame = 0;
      this.port.postMessage({ type: "frame", frame: this.pipeline.frame() } satisfies DspMessage);
    }
    return true;
  }
}

registerProcessor("eti-dsp", DspProcessor);
