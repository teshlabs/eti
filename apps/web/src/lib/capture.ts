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
  report: CaptureReport;
  /** The audio graph, for anything that taps the same microphone, such as the recorder. */
  context: AudioContext;
  source: MediaStreamAudioSourceNode;
  /** Latest block of raw samples, for the level readout. */
  readBlock(into: Float32Array): void;
  stop(): void;
}

export async function startCapture(): Promise<LiveCapture> {
  if (!navigator.mediaDevices?.getUserMedia) throw new TypeError("getUserMedia is not available");
  const stream = await navigator.mediaDevices.getUserMedia({ audio: RAW_CONSTRAINTS });
  const track = stream.getAudioTracks()[0];
  if (!track) {
    stream.getTracks().forEach((t) => t.stop());
    throw new DOMException("No audio track", "NotFoundError");
  }
  const context = new AudioContext();
  const analyser = context.createAnalyser();
  analyser.fftSize = 2048;
  const source = context.createMediaStreamSource(stream);
  source.connect(analyser);
  // Some browsers start the context suspended until it is resumed from a tap.
  await context.resume();

  return {
    report: describeCapture(track.getSettings(), context.sampleRate),
    context,
    source,
    readBlock: (into) => analyser.getFloatTimeDomainData(into as Float32Array<ArrayBuffer>),
    stop: () => {
      stream.getTracks().forEach((t) => t.stop());
      void context.close();
    },
  };
}
