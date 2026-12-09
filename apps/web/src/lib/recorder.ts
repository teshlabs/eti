import recorderWorkletUrl from "../recorder-worklet.ts?worker&url";
import type { RecordingLabel, RecordingStore, SessionRecord } from "./recordings";

/** Seconds of audio gathered in memory before a chunk is written. A crash loses at most this much. */
const WRITE_SECONDS = 5;

export interface ActiveRecording {
  session: SessionRecord;
  /** Stop, write what is left, and return the final record. */
  stop(): Promise<SessionRecord>;
  /** Samples handed over so far, written or not. */
  samples(): number;
}

export interface RecorderInput {
  context: AudioContext;
  source: AudioNode;
}

export async function startRecording(
  input: RecorderInput,
  store: RecordingStore,
  label: RecordingLabel,
): Promise<ActiveRecording> {
  const { context, source } = input;
  await context.audioWorklet.addModule(recorderWorkletUrl);
  const session = await store.create({
    id: crypto.randomUUID(),
    startedAt: Date.now(),
    label,
    sampleRate: context.sampleRate,
  });

  const node = new AudioWorkletNode(context, "eti-recorder", { numberOfInputs: 1, numberOfOutputs: 1, channelCount: 1 });
  // A node nobody listens to may never be run, so give it a muted way out.
  const mute = context.createGain();
  mute.gain.value = 0;
  source.connect(node);
  node.connect(mute).connect(context.destination);

  const writeEvery = Math.round(context.sampleRate * WRITE_SECONDS);
  let pending: Float32Array[] = [];
  let pendingSamples = 0;
  let total = 0;
  let writing: Promise<void> = Promise.resolve();
  let failure: unknown;

  const flushPending = (): void => {
    if (pendingSamples === 0) return;
    const joined = new Float32Array(pendingSamples);
    let at = 0;
    for (const p of pending) {
      joined.set(p, at);
      at += p.length;
    }
    pending = [];
    pendingSamples = 0;
    // Writes are chained so chunks land in order even if one is slow.
    writing = writing.then(() => store.append(session.id, joined)).catch((error: unknown) => {
      failure = error;
    });
  };

  let resolveFlush: (() => void) | undefined;
  node.port.onmessage = (event: MessageEvent<ArrayBuffer>) => {
    const block = new Float32Array(event.data);
    pending.push(block);
    pendingSamples += block.length;
    total += block.length;
    if (pendingSamples >= writeEvery) flushPending();
    // The reply to a stop request may be empty; either way it is the last message.
    if (resolveFlush) {
      resolveFlush();
      resolveFlush = undefined;
    }
  };

  return {
    session,
    samples: () => total,
    async stop() {
      const lastBlock = new Promise<void>((resolve) => {
        resolveFlush = resolve;
      });
      node.port.postMessage("flush");
      await lastBlock;
      node.disconnect();
      source.disconnect(node);
      flushPending();
      await writing;
      if (failure) throw failure instanceof Error ? failure : new Error("Could not save the recording");
      const [record] = (await store.list()).filter((r) => r.id === session.id);
      return record ?? session;
    },
  };
}
