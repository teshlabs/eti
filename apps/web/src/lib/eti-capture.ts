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
  /**
   * What the phone said about its own processing on this recording, after Etí asked it to turn
   * any off: "aec:off;ns:none;agc:off". Missing from app builds before this was added.
   */
  processing?: string;
}

export interface NativeAudioChunk {
  /** Mono 16-bit little-endian samples, base64 encoded. */
  pcm: string;
}

export type NativePermissionState = "granted" | "denied" | "prompt" | "prompt-with-rationale";
export interface NativePermissions {
  microphone: NativePermissionState;
  /** Only for the "Etí is listening" notice. Refusing it never stops listening. */
  notifications?: NativePermissionState;
}

export interface NativeStopped {
  /** Why the service ended without being asked to, in words for the log. */
  reason: string;
}

export interface EtiCapturePlugin {
  checkPermissions(): Promise<NativePermissions>;
  requestPermissions(options?: { permissions?: Array<"microphone" | "notifications"> }): Promise<NativePermissions>;
  start(): Promise<NativeStartResult>;
  stop(): Promise<void>;
  addListener(event: "audio", listener: (chunk: NativeAudioChunk) => void): Promise<PluginListenerHandle>;
  addListener(event: "stopped", listener: (info: NativeStopped) => void): Promise<PluginListenerHandle>;
}

export const EtiCapture = registerPlugin<EtiCapturePlugin>("EtiCapture");
