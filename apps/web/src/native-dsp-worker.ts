// Runs the measuring engine off the main thread for the Android app, where there is no
// audio graph to host it. Samples arrive from the native capture; frames go back.
import { createAnalysisPipeline, type AnalysisFrame } from "@eti/engine";
import { createNativeDsp } from "./lib/native-pcm";
import ringModel from "../../../packages/dsp/src/feedback/ring-model.json";

export type NativeDspIn =
  | { type: "init"; sampleRate: number }
  | { type: "pcm"; samples: Float32Array }
  | { type: "reset" };

export interface NativeDspOut {
  type: "frame";
  frame: AnalysisFrame;
}

let dsp: ReturnType<typeof createNativeDsp> | null = null;

self.onmessage = (event: MessageEvent<NativeDspIn>) => {
  const message = event.data;
  if (message.type === "init") {
    dsp = createNativeDsp(message.sampleRate, (frame) => {
      (self as unknown as Worker).postMessage({ type: "frame", frame } satisfies NativeDspOut);
    }, createAnalysisPipeline({ sampleRate: message.sampleRate, ringModel }));
  } else if (message.type === "pcm") dsp?.push(message.samples);
  else dsp?.reset();
};
