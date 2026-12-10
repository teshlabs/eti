import { startMemoryRecorder } from "./memory-recorder";
import type { LiveCapture } from "./capture";
import type { SoundcheckIo } from "./soundcheck-flow";

/** Soundcheck input and output on the phone, using the microphone that is already open. */

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function createWebAudioIo(capture: LiveCapture): SoundcheckIo {
  const { context, source } = capture;
  if (!context || !source) throw new Error("Soundcheck needs the browser microphone, not the native capture");
  return {
    sampleRate: context.sampleRate,

    async playAndRecord(signal, tailSeconds, onSeconds) {
      const recorder = await startMemoryRecorder(context, source);
      const buffer = context.createBuffer(1, signal.length, context.sampleRate);
      buffer.copyToChannel(signal as Float32Array<ArrayBuffer>, 0);
      const player = context.createBufferSource();
      player.buffer = buffer;
      player.connect(context.destination);
      const startedAt = context.currentTime;
      const ended = new Promise<void>((resolve) => {
        player.onended = () => resolve();
      });
      player.start();
      const ticker = setInterval(() => onSeconds(context.currentTime - startedAt), 250);
      try {
        await ended;
        await wait(tailSeconds * 1000);
      } finally {
        clearInterval(ticker);
      }
      return recorder.stop();
    },

    async listenUntil(isEnough, maxSeconds, onSeconds) {
      const recorder = await startMemoryRecorder(context, source);
      const startedAt = context.currentTime;
      try {
        for (;;) {
          await wait(2000);
          const seconds = context.currentTime - startedAt;
          onSeconds(seconds);
          if (seconds >= maxSeconds || isEnough(recorder.snapshot())) break;
        }
      } finally {
        // Fall through to stop() below even if the check threw.
      }
      return recorder.stop();
    },
  };
}
