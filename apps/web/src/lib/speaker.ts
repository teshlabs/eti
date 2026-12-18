/**
 * Plays a test signal from the phone's own speaker. In the browser the microphone's audio graph
 * is reused; in the Android app the microphone is the native capture, which has no graph, so a
 * graph of its own is made for playing only. Playing needs no microphone permission.
 */

export interface Playing {
  /** Resolves when a one-shot signal has finished. Never resolves for a loop until stopped. */
  ended: Promise<void>;
  /** Seconds since playback started, on the audio clock. */
  seconds(): number;
  stop(): void;
}

export interface Speaker {
  play(signal: Float32Array, sampleRate: number, options?: { loop?: boolean }): Promise<Playing>;
  /** Closes the graph if this speaker made it. A graph borrowed from the microphone is left open. */
  close(): void;
}

export function createSpeaker(borrowed: AudioContext | null = null): Speaker {
  let own: AudioContext | null = null;
  const context = (): AudioContext => borrowed ?? (own ??= new AudioContext());
  return {
    async play(signal, sampleRate, options = {}) {
      const ctx = context();
      // The Android web view may start the graph suspended; playback follows a tap, so this resumes it.
      await ctx.resume();
      // A buffer at the signal's own rate is resampled by the graph, so a sweep made for the
      // microphone's rate plays correctly whatever rate the speaker runs at.
      const buffer = ctx.createBuffer(1, signal.length, sampleRate);
      buffer.copyToChannel(signal as Float32Array<ArrayBuffer>, 0);
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = options.loop ?? false;
      source.connect(ctx.destination);
      const ended = new Promise<void>((resolve) => {
        source.onended = () => resolve();
      });
      const startedAt = ctx.currentTime;
      source.start();
      let stopped = false;
      return {
        ended,
        seconds: () => ctx.currentTime - startedAt,
        stop() {
          if (stopped) return;
          stopped = true;
          try {
            source.stop();
          } catch {
            // Already ended.
          }
          source.disconnect();
        },
      };
    },
    close() {
      if (own) void own.close();
      own = null;
    },
  };
}
