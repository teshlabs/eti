import WholeEarWorker from "../whole-ear-worker.ts?worker";
import type { WholeEarInit, WholeEarReply } from "../whole-ear-worker";
import type { WholeEarConfig } from "@eti/ml";
import type { LiveCapture } from "./capture";

/**
 * The retrained ear (packages/ml/src/whole-ear.ts) on its own worker. When it loads, its readings feed
 * the Hearing panel and the advice in place of the recogniser's part list; the recogniser keeps the
 * moment and the room gate. If the model file is missing or anything fails, nothing else changes and
 * the recogniser's list stays.
 *
 * `eti.whole-ear` set to "off" in storage turns it off on one phone, to compare by ear with no new build.
 */
export function wholeEarSwitchOn(storage: Pick<Storage, "getItem"> | null): boolean {
  try {
    return storage?.getItem("eti.whole-ear") !== "off";
  } catch {
    return true;
  }
}

/** One reading of the ear: its scores and, when its file has a level reader, that reader's numbers. */
export type WholeEarListener = (scores: Float32Array, timeSeconds: number, config: WholeEarConfig, levels: Float32Array | null) => void;

export interface WholeEarRun {
  onScores(listener: WholeEarListener): () => void;
  failed(): string | null;
  stop(): void;
}

export async function startWholeEar(capture: LiveCapture, modelUrl = "/models/whole-ear.onnx", configUrl = "/models/whole-ear.json"): Promise<WholeEarRun> {
  const channel = new MessageChannel();
  const stopTap = await capture.tap(channel.port1);
  const worker = new WholeEarWorker();
  const listeners = new Set<WholeEarListener>();
  let config: WholeEarConfig | null = null;
  let why: string | null = null;
  worker.onmessage = (event: MessageEvent<WholeEarReply>) => {
    const reply = event.data;
    if (reply.type === "failed") why = reply.message;
    else if (reply.type === "ready") config = reply.config;
    else if (reply.type === "scores" && config) for (const l of listeners) l(reply.scores, reply.timeSeconds, config, reply.levels);
  };
  worker.onerror = () => {
    why = "The ear stopped unexpectedly.";
  };
  const init: WholeEarInit = { type: "init", inputRate: capture.sampleRate, audio: channel.port2, modelUrl, configUrl };
  worker.postMessage(init, [channel.port2]);
  return {
    onScores: (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    failed: () => why,
    stop() {
      listeners.clear();
      stopTap();
      worker.terminate();
    },
  };
}
