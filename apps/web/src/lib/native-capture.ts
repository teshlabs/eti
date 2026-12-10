import type { AnalysisFrame } from "@eti/engine";
import NativeDspWorker from "../native-dsp-worker.ts?worker";
import type { NativeDspOut } from "../native-dsp-worker";
import type { LiveCapture } from "./capture";
import { EtiCapture } from "./eti-capture";
import { decodePcm16, describeNative } from "./native-pcm";

/**
 * Capture for the Android app. It matches the browser capture so the rest of the app does
 * not care where the sound comes from. Throws a DOMException named like the browser's own
 * errors so the existing failure messages apply.
 */
export async function startNativeCapture(): Promise<LiveCapture> {
  let permission = (await EtiCapture.checkPermissions()).microphone;
  if (permission !== "granted") permission = (await EtiCapture.requestPermissions()).microphone;
  if (permission !== "granted") throw new DOMException("Microphone permission refused", "NotAllowedError");

  const started = await EtiCapture.start().catch((error: unknown) => {
    throw new DOMException(error instanceof Error ? error.message : "The microphone did not start", "NotReadableError");
  });

  const worker = new NativeDspWorker();
  worker.postMessage({ type: "init", sampleRate: started.sampleRate });
  const listeners = new Set<(frame: AnalysisFrame) => void>();
  worker.onmessage = (event: MessageEvent<NativeDspOut>) => {
    if (event.data.type !== "frame") return;
    for (const listener of listeners) listener(event.data.frame);
  };

  const taps = new Set<MessagePort>();
  const audio = await EtiCapture.addListener("audio", (chunk) => {
    const samples = decodePcm16(chunk.pcm);
    // The recogniser gets its own copy because a transferred buffer cannot be shared.
    for (const port of taps) {
      const copy = samples.slice();
      port.postMessage(copy, [copy.buffer]);
    }
    worker.postMessage({ type: "pcm", samples }, [samples.buffer]);
  });

  let stopped = false;
  return {
    kind: "native",
    report: describeNative(started.source, started.sampleRate),
    sampleRate: started.sampleRate,
    context: null,
    source: null,
    async tap(port) {
      taps.add(port);
      return () => {
        taps.delete(port);
      };
    },
    onFrame(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    stop() {
      if (stopped) return;
      stopped = true;
      listeners.clear();
      taps.clear();
      void audio.remove();
      worker.terminate();
      void EtiCapture.stop();
    },
  };
}
