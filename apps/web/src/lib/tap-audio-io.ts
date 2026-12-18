import type { LiveCapture } from "./capture";
import type { SoundcheckIo } from "./soundcheck-flow";
import type { Speaker } from "./speaker";
import { createWebAudioIo } from "./web-audio-io";

/**
 * Room check input and output for the Android app. The microphone is the native capture, read
 * through its tap, and the tone plays from a separate speaker. The recording starts before the
 * tone, as in the browser version, so the room analysis finds the tone's start the same way.
 */

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

interface TapRecorder {
  snapshot(): Float32Array;
  stop(): Float32Array;
}

async function startTapRecorder(capture: LiveCapture): Promise<TapRecorder> {
  const channel = new MessageChannel();
  const blocks: Float32Array[] = [];
  let total = 0;
  channel.port1.onmessage = (event: MessageEvent<Float32Array>) => {
    blocks.push(event.data);
    total += event.data.length;
  };
  const off = await capture.tap(channel.port2);
  const join = (): Float32Array => {
    const out = new Float32Array(total);
    let at = 0;
    for (const b of blocks) {
      out.set(b, at);
      at += b.length;
    }
    return out;
  };
  return {
    snapshot: join,
    stop() {
      off();
      channel.port1.onmessage = null;
      channel.port1.close();
      return join();
    },
  };
}

export function createTapAudioIo(capture: LiveCapture, speaker: Speaker, clock: () => number = () => performance.now() / 1000): SoundcheckIo {
  return {
    sampleRate: capture.sampleRate,

    async playAndRecord(signal, tailSeconds, onSeconds) {
      const recorder = await startTapRecorder(capture);
      let playing: Awaited<ReturnType<Speaker["play"]>> | null = null;
      let ticker: ReturnType<typeof setInterval> | undefined;
      try {
        playing = await speaker.play(signal, capture.sampleRate);
        const current = playing;
        ticker = setInterval(() => onSeconds(current.seconds()), 250);
        await current.ended;
        await wait(tailSeconds * 1000);
        return recorder.stop();
      } catch (error) {
        recorder.stop();
        throw error;
      } finally {
        clearInterval(ticker);
        playing?.stop();
        speaker.close();
      }
    },

    async listenUntil(isEnough, maxSeconds, onSeconds) {
      const recorder = await startTapRecorder(capture);
      const startedAt = clock();
      for (;;) {
        await wait(2000);
        const seconds = clock() - startedAt;
        onSeconds(seconds);
        if (seconds >= maxSeconds || isEnough(recorder.snapshot())) break;
      }
      return recorder.stop();
    },
  };
}

/** The room check's input and output for whichever microphone the capture is. */
export function audioIoFor(capture: LiveCapture, speaker: () => Speaker): SoundcheckIo {
  if (capture.context && capture.source) return createWebAudioIo(capture);
  return createTapAudioIo(capture, speaker());
}
