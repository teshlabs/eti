import { registerPlugin } from "@capacitor/core";
import type { PluginListenerHandle } from "@capacitor/core";

/**
 * The Android app's own microphone capture. The native side records in a foreground
 * service so the phone keeps listening when the screen locks or another app is in front,
 * and hands the samples to the web code in small chunks.
 */

/** Which Android audio source ended up being used. */
export type NativeSource = "unprocessed" | "voice-recognition" | "mic";

export interface NativeStartResult {
  /** Samples a second actually delivered. The phone decides, so it is read back, never assumed. */
  sampleRate: number;
  source: NativeSource;
}

export interface NativeAudioChunk {
  /** Mono 16-bit little-endian samples, base64 encoded. */
  pcm: string;
}

export interface NativeStopped {
  /** Why the service ended without being asked to, in words for the log. */
  reason: string;
}

export interface EtiCapturePlugin {
  checkPermissions(): Promise<{ microphone: "granted" | "denied" | "prompt" | "prompt-with-rationale" }>;
  requestPermissions(): Promise<{ microphone: "granted" | "denied" | "prompt" | "prompt-with-rationale" }>;
  start(): Promise<NativeStartResult>;
  stop(): Promise<void>;
  addListener(event: "audio", listener: (chunk: NativeAudioChunk) => void): Promise<PluginListenerHandle>;
  addListener(event: "stopped", listener: (info: NativeStopped) => void): Promise<PluginListenerHandle>;
}

export const EtiCapture = registerPlugin<EtiCapturePlugin>("EtiCapture");
