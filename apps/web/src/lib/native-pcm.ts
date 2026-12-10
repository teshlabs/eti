import { createAnalysisPipeline, type AnalysisFrame, type AnalysisPipeline } from "@eti/engine";
import type { CaptureReport } from "./capture";
import type { NativeSource } from "./eti-capture";

/** Decodes base64 of 16-bit little-endian mono samples into floats in -1..1. */
export function decodePcm16(base64: string): Float32Array {
  const binary = atob(base64);
  // An odd byte count would be a half sample; drop it rather than invent a value.
  const count = Math.floor(binary.length / 2);
  const out = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const lo = binary.charCodeAt(2 * i);
    const hi = binary.charCodeAt(2 * i + 1);
    const value = (hi << 8) | lo;
    out[i] = (value >= 0x8000 ? value - 0x10000 : value) / 32768;
  }
  return out;
}

/** Encodes floats as base64 16-bit samples; the native side does the real work, this is for tests. */
export function encodePcm16(samples: Float32Array): string {
  let binary = "";
  for (const s of samples) {
    const v = Math.max(-1, Math.min(1, s));
    const int = Math.round(v < 0 ? v * 32768 : v * 32767);
    const u = int < 0 ? int + 0x10000 : int;
    binary += String.fromCharCode(u & 0xff, u >> 8);
  }
  return btoa(binary);
}

const FRAME_SECONDS = 0.1;

/**
 * The same measuring engine the browser runs on its audio thread, driven by chunks instead.
 * A frame comes out for every tenth of a second of audio, counted in samples, so the
 * pace follows the microphone and not the timers, which a locked phone slows down.
 */
export function createNativeDsp(
  sampleRate: number,
  emit: (frame: AnalysisFrame) => void,
  pipeline: AnalysisPipeline = createAnalysisPipeline({ sampleRate }),
): { push(samples: Float32Array): void; reset(): void } {
  const every = Math.round(sampleRate * FRAME_SECONDS);
  let since = 0;
  return {
    push(samples) {
      pipeline.push(samples);
      since += samples.length;
      // A chunk can span more than one frame; emitting once is enough, the meters are slow.
      if (since >= every) {
        since %= every;
        emit(pipeline.frame());
      }
    },
    reset() {
      since = 0;
      pipeline.reset();
    },
  };
}

/**
 * What the app can honestly say about phone processing for each Android source. Only the
 * unprocessed source promises raw sound; the others may carry gain or noise control the
 * app cannot read back, so they stay unknown rather than being called off.
 */
export function describeNative(source: NativeSource, sampleRate: number): CaptureReport {
  const off = source === "unprocessed";
  return {
    echoCancellation: off ? "off" : "unknown",
    noiseSuppression: off ? "off" : "unknown",
    autoGainControl: off ? "off" : "unknown",
    processingOff: off ? true : null,
    trackSampleRate: sampleRate,
    contextSampleRate: sampleRate,
    channelCount: 1,
  };
}

/** The reason the Android service gives when the volunteer pressed Stop on the notification. */
export const STOP_ACTION_REASON = "stop-action";
export const stoppedFromNotification = (reason: string): boolean => reason === STOP_ACTION_REASON;
