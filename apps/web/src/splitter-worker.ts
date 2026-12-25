// Runs the light splitter off the main thread, beside the recognition worker but apart from it, so a
// phone that cannot keep up with one never slows the other. Audio arrives from its own tap on the mic.
import * as ort from "onnxruntime-web/wasm";
import wasmUrl from "onnxruntime-web/ort-wasm-simd-threaded.wasm?url";
import { SPLITTER_RATE, SPLITTER_WINDOW_SECONDS, createResampler, createSplitterRunner, type OrtLike, type SplitterReading } from "@eti/ml";

export interface SplitterInit {
  type: "init";
  inputRate: number;
  audio: MessagePort;
  modelUrl: string;
}

export type SplitterReply =
  | { type: "ready" }
  | { type: "reading"; reading: SplitterReading; timeSeconds: number; inferMs: number }
  | { type: "failed"; message: string };

const scope = self as unknown as {
  onmessage: ((event: MessageEvent<SplitterInit>) => void) | null;
  postMessage(message: SplitterReply): void;
};

/** A new reading every two seconds, each over the last five: often enough to follow a song, light on the phone. */
const EVERY_SECONDS = 2;

async function start({ inputRate, audio, modelUrl }: SplitterInit): Promise<void> {
  try {
    ort.env.wasm.wasmPaths = { wasm: wasmUrl };
    ort.env.wasm.numThreads = 1;
    const response = await fetch(modelUrl);
    if (!response.ok) throw new Error(`The splitter could not be loaded (${response.status}).`);
    const runner = await createSplitterRunner(ort as unknown as OrtLike, new Uint8Array(await response.arrayBuffer()));
    const resample = createResampler(inputRate, SPLITTER_RATE);
    const window = new Float32Array(SPLITTER_WINDOW_SECONDS * SPLITTER_RATE);
    let filled = 0;
    let sinceReading = 0;
    let heard = 0;
    let busy = false;
    audio.onmessage = (message: MessageEvent<Float32Array>) => {
      const block = resample.push(message.data);
      // The window slides: the newest five seconds, oldest first.
      if (block.length >= window.length) window.set(block.subarray(block.length - window.length));
      else {
        window.copyWithin(0, block.length);
        window.set(block, window.length - block.length);
      }
      filled = Math.min(window.length, filled + block.length);
      sinceReading += block.length;
      heard += block.length;
      // A reading that is still running is never queued behind: the next one starts from fresher sound.
      if (busy || filled < window.length || sinceReading < EVERY_SECONDS * SPLITTER_RATE) return;
      sinceReading = 0;
      busy = true;
      const started = performance.now();
      const at = heard / SPLITTER_RATE;
      runner
        .read(window.slice())
        .then((reading) => {
          if (reading) scope.postMessage({ type: "reading", reading, timeSeconds: at, inferMs: performance.now() - started });
        })
        .catch((error: unknown) => scope.postMessage({ type: "failed", message: error instanceof Error ? error.message : "The splitter stopped." }))
        .finally(() => {
          busy = false;
        });
    };
    scope.postMessage({ type: "ready" });
  } catch (error) {
    scope.postMessage({ type: "failed", message: error instanceof Error ? error.message : "The splitter could not start." });
  }
}

scope.onmessage = (event) => {
  if (event.data.type === "init") void start(event.data);
};
