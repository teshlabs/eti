import { IDBFactory } from "fake-indexeddb";
import { describe, expect, it } from "vitest";
import { openDb } from "./db";
import { startTapRecording } from "./recorder";
import { createRecordingStore, planParts } from "./recordings";

const tick = () => new Promise((r) => setTimeout(r, 0));

describe("startTapRecording", () => {
  it("keeps every sample a tap sends, in order, across several writes", async () => {
    const store = createRecordingStore(await openDb(new IDBFactory()));
    const sampleRate = 1000; // small, so a 5-second write happens within the test
    let sink: MessagePort | null = null;
    let untapped = false;
    const rec = await startTapRecording(
      {
        sampleRate,
        tap: async (port) => {
          sink = port;
          return () => {
            untapped = true;
          };
        },
      },
      store,
      "service",
    );
    // A ramp, so any lost or reordered block shows up.
    const sent: number[] = [];
    for (let block = 0; block < 130; block++) {
      const samples = new Float32Array(100).map((_, i) => ((block * 100 + i) % 2000) / 2000 - 0.5);
      sent.push(...samples);
      sink!.postMessage(samples, [samples.buffer]);
      if (block % 20 === 0) await tick();
    }
    const record = await rec.stop();
    expect(untapped).toBe(true);
    expect(record.samples).toBe(13000);
    const [plan] = planParts(record.samples, record.sampleRate);
    const wav = new Int16Array((await (await store.buildPart(record.id, plan!)).arrayBuffer()).slice(44));
    expect(wav.length).toBe(13000);
    for (let i = 0; i < sent.length; i += 997) expect(wav[i]! / 32767).toBeCloseTo(sent[i]!, 3);
  });
});
