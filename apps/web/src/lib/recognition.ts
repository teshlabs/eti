import tapWorkletUrl from "../ml-tap-worklet.ts?worker&url";
import MlWorker from "../ml-worker.ts?worker";
import type { MlInit, MlReply, MlSummary } from "../ml-worker";
import type { LiveCapture } from "./capture";

export type RecognitionStatus = "loading" | "ready" | "failed";

export interface Recognition {
  status(): RecognitionStatus;
  /** Why it failed, in words for a volunteer. Empty unless failed. */
  reason(): string;
  onResult(listener: (summary: MlSummary) => void): () => void;
  onStatus(listener: (status: RecognitionStatus) => void): () => void;
  stop(): void;
}

/**
 * Starts recognition on the same microphone the meters use. If anything here fails the
 * meters carry on; the Live screen just says the extra help is off.
 */
export async function startRecognition(capture: LiveCapture, modelUrl = "/models/yamnet.onnx"): Promise<Recognition> {
  const { context, source } = capture;
  await context.audioWorklet.addModule(tapWorkletUrl);
  const tap = new AudioWorkletNode(context, "eti-ml-tap", { numberOfInputs: 1, numberOfOutputs: 1, channelCount: 1 });
  const mute = context.createGain();
  mute.gain.value = 0;
  source.connect(tap);
  tap.connect(mute).connect(context.destination);

  const channel = new MessageChannel();
  tap.port.postMessage({ port: channel.port1 }, [channel.port1]);
  const worker = new MlWorker();
  let state: RecognitionStatus = "loading";
  let why = "";
  const results = new Set<(s: MlSummary) => void>();
  const statuses = new Set<(s: RecognitionStatus) => void>();
  const setState = (next: RecognitionStatus): void => {
    state = next;
    for (const l of statuses) l(next);
  };

  worker.onmessage = (event: MessageEvent<MlReply>) => {
    const reply = event.data;
    if (reply.type === "ready") setState("ready");
    else if (reply.type === "failed") {
      why = reply.message;
      setState("failed");
    } else for (const l of results) l(reply.summary);
  };
  worker.onerror = () => {
    why = "Recognition stopped unexpectedly.";
    setState("failed");
  };
  const init: MlInit = { type: "init", inputRate: context.sampleRate, audio: channel.port2, modelUrl };
  worker.postMessage(init, [channel.port2]);

  return {
    status: () => state,
    reason: () => why,
    onResult: (l) => {
      results.add(l);
      return () => results.delete(l);
    },
    onStatus: (l) => {
      statuses.add(l);
      return () => statuses.delete(l);
    },
    stop() {
      results.clear();
      statuses.clear();
      tap.port.onmessage = null;
      try {
        source.disconnect(tap);
      } catch {
        // Already disconnected when the context closed.
      }
      worker.terminate();
    },
  };
}
