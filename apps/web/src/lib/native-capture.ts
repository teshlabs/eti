import type { AnalysisFrame } from "@eti/engine";
import NativeDspWorker from "../native-dsp-worker.ts?worker";
import type { NativeDspOut } from "../native-dsp-worker";
import type { LiveCapture } from "./capture";
import { EtiCapture } from "./eti-capture";
import { decodePcm16, describeNative, stoppedFromNotification } from "./native-pcm";
import { createCaptureShare } from "./shared-capture";

/**
 * Capture for the Android app. It matches the browser capture so the rest of the app does
 * not care where the sound comes from. Throws a DOMException named like the browser's own
 * errors so the existing failure messages apply.
 */
async function openNativeCapture(): Promise<LiveCapture> {
  const before = await EtiCapture.checkPermissions();
  let permission = before.microphone;
  if (permission !== "granted") permission = (await EtiCapture.requestPermissions({ permissions: ["microphone"] })).microphone;
  // The notification is a courtesy so the volunteer can see and stop listening. Ask once, and carry on whatever the answer.
  if (before.notifications === "prompt" || before.notifications === "prompt-with-rationale") {
    await EtiCapture.requestPermissions({ permissions: ["notifications"] }).catch(() => undefined);
  }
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

  const userStopListeners = new Set<() => void>();
  const stoppedEvent = await EtiCapture.addListener("stopped", (info) => {
    if (stoppedFromNotification(info.reason)) for (const listener of userStopListeners) listener();
  });

  let stopped = false;
  return {
    kind: "native",
    report: describeNative(started.source, started.sampleRate, started.processing),
    sampleRate: started.sampleRate,
    context: null,
    source: null,
    async tap(port) {
      taps.add(port);
      return () => {
        taps.delete(port);
      };
    },
    onUserStop(listener) {
      userStopListeners.add(listener);
      return () => userStopListeners.delete(listener);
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
      void stoppedEvent.remove();
      userStopListeners.clear();
      worker.terminate();
      void EtiCapture.stop();
    },
  };
}

/**
 * The Android capture, shared. Calibration, the room check and the band lesson open it while a
 * service may already be listening; they borrow that capture instead of starting a second one.
 */
export const startNativeCapture = createCaptureShare(openNativeCapture);
