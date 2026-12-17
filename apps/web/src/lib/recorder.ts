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

/** Any capture that can hand over raw samples: the Android app's own capture, or the browser's. */
export interface TapInput {
  sampleRate: number;
  tap(port: MessagePort): Promise<() => void>;
}

/**
 * Records through the capture's raw-sample tap instead of an audio graph. The Android app's
 * capture has no audio graph (the microphone belongs to a foreground service), so without this
 * the church recording loop only worked in Chrome, not on the phone the volunteer actually uses.
 */
export async function startTapRecording(
  input: TapInput,
  store: RecordingStore,
  label: RecordingLabel,
  channel: () => { port1: MessagePort; port2: MessagePort } = () => new MessageChannel(),
): Promise<ActiveRecording> {
  const session = await store.create({ id: crypto.randomUUID(), startedAt: Date.now(), label, sampleRate: input.sampleRate });
  const writeEvery = Math.round(input.sampleRate * WRITE_SECONDS);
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
    // Chained, so chunks land in order even if one write is slow.
    writing = writing.then(() => store.append(session.id, joined)).catch((error: unknown) => {
      failure = error;
    });
  };

  const { port1, port2 } = channel();
  port1.onmessage = (event: MessageEvent<Float32Array | ArrayBuffer>) => {
    const block = event.data instanceof Float32Array ? event.data : new Float32Array(event.data);
    pending.push(block);
    pendingSamples += block.length;
    total += block.length;
    if (pendingSamples >= writeEvery) flushPending();
  };
  const untap = await input.tap(port2);

  return {
    session,
    samples: () => total,
    async stop() {
      untap();
      // Messages already sent are delivered before this timer fires, so nothing in flight is lost.
      await new Promise((resolve) => setTimeout(resolve, 0));
      port1.onmessage = null;
      port1.close();
      flushPending();
      await writing;
      if (failure) throw failure instanceof Error ? failure : new Error("Could not save the recording");
      const [record] = (await store.list()).filter((r) => r.id === session.id);
      return record ?? session;
    },
  };
}
