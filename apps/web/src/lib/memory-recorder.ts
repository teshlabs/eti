import recorderWorkletUrl from "../recorder-worklet.ts?worker&url";

/**
 * Records the microphone into memory, for the few tens of seconds a soundcheck needs. The
 * longer service recorder in recorder.ts writes to storage instead; this one trades that
 * for being able to read the recording while it is still going.
 */

export interface MemoryRecorder {
  /** Samples gathered so far. */
  length(): number;
  /** Everything recorded so far as one array, without stopping. */
  snapshot(): Float32Array;
  stop(): Promise<Float32Array>;
}

export async function startMemoryRecorder(context: AudioContext, source: AudioNode): Promise<MemoryRecorder> {
  await context.audioWorklet.addModule(recorderWorkletUrl);
  const node = new AudioWorkletNode(context, "eti-recorder", { numberOfInputs: 1, numberOfOutputs: 1, channelCount: 1 });
  const mute = context.createGain();
  mute.gain.value = 0;
  source.connect(node);
  node.connect(mute).connect(context.destination);

  const blocks: Float32Array[] = [];
  let total = 0;
  let onLast: (() => void) | undefined;
  node.port.onmessage = (event: MessageEvent<ArrayBuffer>) => {
    const block = new Float32Array(event.data);
    blocks.push(block);
    total += block.length;
    if (onLast) {
      onLast();
      onLast = undefined;
    }
  };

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
    length: () => total,
    snapshot: join,
    async stop() {
      const last = new Promise<void>((resolve) => {
        onLast = resolve;
      });
      node.port.postMessage("flush");
      await last;
      node.disconnect();
      source.disconnect(node);
      return join();
    },
  };
}
