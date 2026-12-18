import type { AnalysisFrame } from "@eti/engine";
import dspWorkletUrl from "../dsp-worklet.ts?worker&url";
import tapWorkletUrl from "../ml-tap-worklet.ts?worker&url";
import { Capacitor } from "@capacitor/core";
import { startNativeCapture } from "./native-capture";

/**
 * Microphone capture for the web shell. Etí needs the raw room sound, so every phone
 * processing stage is requested off. Browsers may ignore the request, which is why the
 * settings actually applied are read back and reported rather than assumed.
 */

export const RAW_CONSTRAINTS: MediaTrackConstraints = {
  echoCancellation: false,
  noiseSuppression: false,
  autoGainControl: false,
  channelCount: 1,
};

export type Stage = "off" | "on" | "unknown";

export interface CaptureReport {
  echoCancellation: Stage;
  noiseSuppression: Stage;
  autoGainControl: Stage;
  /** True when all three are confirmed off, false when any is on, null when unsure. */
  processingOff: boolean | null;
  /** Sample rate the browser reports for the track, if it says. */
  trackSampleRate: number | null;
  /** Sample rate the audio graph runs at. */
  contextSampleRate: number;
  channelCount: number | null;
}

// Newer browsers can report a mode string (for example "remote-only") instead of a
// boolean. Any value other than false means some processing is running.
function stage(value: boolean | string | undefined): Stage {
  if (value === undefined) return "unknown";
  return value === false ? "off" : "on";
}

export function describeCapture(settings: MediaTrackSettings, contextSampleRate: number): CaptureReport {
  const echoCancellation = stage(settings.echoCancellation);
  const noiseSuppression = stage(settings.noiseSuppression);
  const autoGainControl = stage(settings.autoGainControl);
  const stages = [echoCancellation, noiseSuppression, autoGainControl];
  // A single stage that is on is enough to say the sound is being changed, even if
  // another stage is unknown.
  const processingOff = stages.includes("on") ? false : stages.includes("unknown") ? null : true;
  return {
    echoCancellation,
    noiseSuppression,
    autoGainControl,
    processingOff,
    trackSampleRate: settings.sampleRate ?? null,
    contextSampleRate,
    channelCount: settings.channelCount ?? null,
  };
}

export type CaptureFailure = "denied" | "no-mic" | "busy" | "unsupported" | "other";

export function classifyFailure(error: unknown): CaptureFailure {
  const name = error instanceof DOMException || error instanceof Error ? error.name : "";
  if (name === "NotAllowedError" || name === "SecurityError") return "denied";
  if (name === "NotFoundError" || name === "OverconstrainedError") return "no-mic";
  if (name === "NotReadableError" || name === "AbortError") return "busy";
  if (name === "TypeError") return "unsupported";
  return "other";
}

export const FAILURE_MESSAGES: Record<CaptureFailure, string> = {
  denied: "Etí cannot hear the room because the microphone is blocked. Allow the microphone for this site in your browser settings, then try again.",
  "no-mic": "No microphone was found on this phone.",
  busy: "The microphone is being used by another app. Close it and try again.",
  unsupported: "This browser cannot listen. Try Chrome on Android.",
  other: "Something stopped the microphone from starting. Try again.",
};

export interface LiveCapture {
  /** Where the sound comes from: the browser's microphone, or the Android app's own capture. */
  kind: "browser" | "native";
  report: CaptureReport;
  /** Samples a second of the audio being measured. */
  sampleRate: number;
  /** The audio graph, for anything that taps the same microphone, such as the recorder. Null for native capture. */
  context: AudioContext | null;
  source: MediaStreamAudioSourceNode | null;
  /** Called about ten times a second with a snapshot of every meter. Returns a function that stops the calls. */
  onFrame(listener: (frame: AnalysisFrame) => void): () => void;
  /**
   * Sends the raw microphone samples to a port in chunks of about a tenth of a second, for the
   * recogniser. Resolves to a function that stops the sending.
   */
  tap(port: MessagePort): Promise<() => void>;
  stop(): void;
  /** Android only: the volunteer pressed Stop on the "Etí is listening" notification. */
  onUserStop?(listener: () => void): () => void;
}

export interface CaptureOptions {
  /**
   * Use the web view's own microphone even inside the Android app. Calibration and the room
   * check used this until they moved to the shared native capture: inside the app the web view's
   * microphone needs a second permission that older installs never declared, so it failed at
   * once. Kept so a screen can still choose the browser route.
   */
  needsAudioGraph?: boolean;
}

export async function startCapture(options: CaptureOptions = {}): Promise<LiveCapture> {
  // Inside the Android app the microphone belongs to a foreground service, which keeps
  // listening with the screen off; the browser route would be cut off there.
  if (Capacitor.isNativePlatform() && !options.needsAudioGraph) return startNativeCapture();
  if (!navigator.mediaDevices?.getUserMedia) throw new TypeError("getUserMedia is not available");
  const stream = await navigator.mediaDevices.getUserMedia({ audio: RAW_CONSTRAINTS });
  const track = stream.getAudioTracks()[0];
  if (!track) {
    stream.getTracks().forEach((t) => t.stop());
    throw new DOMException("No audio track", "NotFoundError");
  }
  const context = new AudioContext();
  const source = context.createMediaStreamSource(stream);
  // Some browsers start the context suspended until it is resumed from a tap.
  await context.resume();
  await context.audioWorklet.addModule(dspWorkletUrl);
  const dsp = new AudioWorkletNode(context, "eti-dsp", { numberOfInputs: 1, numberOfOutputs: 1, channelCount: 1 });
  // A node nobody listens to may never be run, so give it a muted way out.
  const mute = context.createGain();
  mute.gain.value = 0;
  source.connect(dsp);
  dsp.connect(mute).connect(context.destination);

  const listeners = new Set<(frame: AnalysisFrame) => void>();
  dsp.port.onmessage = (event: MessageEvent<{ type: "frame"; frame: AnalysisFrame }>) => {
    if (event.data.type !== "frame") return;
    for (const listener of listeners) listener(event.data.frame);
  };

  return {
    kind: "browser",
    report: describeCapture(track.getSettings(), context.sampleRate),
    sampleRate: context.sampleRate,
    context,
    source,
    async tap(port) {
      await context.audioWorklet.addModule(tapWorkletUrl);
      const node = new AudioWorkletNode(context, "eti-ml-tap", { numberOfInputs: 1, numberOfOutputs: 1, channelCount: 1 });
      const quiet = context.createGain();
      quiet.gain.value = 0;
      source.connect(node);
      node.connect(quiet).connect(context.destination);
      node.port.postMessage({ port }, [port]);
      return () => {
        node.port.onmessage = null;
        try {
          source.disconnect(node);
        } catch {
          // Already disconnected when the context closed.
        }
      };
    },
    onFrame: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    stop: () => {
      listeners.clear();
      dsp.port.onmessage = null;
      stream.getTracks().forEach((t) => t.stop());
      void context.close();
    },
  };
}
