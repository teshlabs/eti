import { IDBFactory } from "fake-indexeddb";
import { beforeEach, describe, expect, it } from "vitest";
import { openDb } from "./db";
import { createRecordingStore, fileName, planParts, type RecordingStore } from "./recordings";
import { WAV_HEADER_BYTES, floatToInt16, wavHeader } from "./wav-encode";

const SR = 48000;

describe("floatToInt16", () => {
  it("maps full scale, zero and half scale", () => {
    expect(Array.from(floatToInt16(new Float32Array([1, -1, 0, 0.5, -0.5])))).toEqual([32767, -32768, 0, 16384, -16384]);
  });
  it("clips instead of wrapping", () => {
    expect(Array.from(floatToInt16(new Float32Array([1.5, -3])))).toEqual([32767, -32768]);
  });
});

describe("wavHeader", () => {
  it("describes a mono 16-bit file of the right size", () => {
    const h = wavHeader(SR, 1000);
    const v = new DataView(h.buffer);
    expect(h.length).toBe(WAV_HEADER_BYTES);
    expect(String.fromCharCode(...h.subarray(0, 4))).toBe("RIFF");
    expect(v.getUint32(4, true)).toBe(36 + 2000);
    expect(v.getUint16(22, true)).toBe(1);
    expect(v.getUint32(24, true)).toBe(SR);
    expect(v.getUint16(34, true)).toBe(16);
    expect(v.getUint32(40, true)).toBe(2000);
  });
});

describe("fileName", () => {
  // Local-time fields, so build the timestamp from local parts and the test holds in any zone.
  const startedAt = new Date(2026, 11, 13, 10, 5).getTime();
  it("carries date, time, label and part", () => {
    expect(fileName({ startedAt, label: "service" }, 2, 3)).toBe("eti_2026-12-13_1005_service_p2of3.wav");
    expect(fileName({ startedAt, label: "ring-test" }, 1, 1)).toBe("eti_2026-12-13_1005_ring-test_p1of1.wav");
  });
});

describe("planParts", () => {
  it("makes one part for a short recording", () => {
    expect(planParts(SR * 60, SR)).toEqual([{ part: 1, parts: 1, startSample: 0, endSample: SR * 60 }]);
  });
  it("splits a two-hour service into 30 minute parts with nothing lost or repeated", () => {
    const total = SR * 7200 + 123;
    const plan = planParts(total, SR);
    expect(plan).toHaveLength(5);
    expect(plan[0]?.startSample).toBe(0);
    expect(plan.at(-1)?.endSample).toBe(total);
    for (let i = 1; i < plan.length; i++) expect(plan[i]?.startSample).toBe(plan[i - 1]?.endSample);
  });
  it("still gives one (empty) part for an empty recording", () => {
    expect(planParts(0, SR)).toHaveLength(1);
  });
});

describe("recording store", () => {
  let store: RecordingStore;
  beforeEach(async () => {
    store = createRecordingStore(await openDb(new IDBFactory()));
  });

  const ramp = (from: number, count: number): Float32Array => Float32Array.from({ length: count }, (_, i) => (from + i) / 100000);

  it("stores chunks of different lengths and rebuilds the exact samples in order", async () => {
    const s = await store.create({ id: "a", startedAt: 1, label: "service", sampleRate: SR });
    await store.append(s.id, ramp(0, 1000));
    await store.append(s.id, ramp(1000, 333));
    await store.append(s.id, ramp(1333, 5000));
    const [record] = await store.list();
    expect(record?.samples).toBe(6333);
    expect(record?.chunkCount).toBe(3);
    const blob = await store.buildPart("a", { part: 1, parts: 1, startSample: 0, endSample: 6333 });
    const bytes = new Uint8Array(await blob.arrayBuffer());
    expect(bytes.length).toBe(WAV_HEADER_BYTES + 6333 * 2);
    const pcm = new Int16Array(bytes.buffer, WAV_HEADER_BYTES, 6333);
    expect(Array.from(pcm)).toEqual(Array.from(floatToInt16(ramp(0, 6333))));
  });

  it("cuts a part across chunk boundaries without gaps", async () => {
    await store.create({ id: "b", startedAt: 1, label: "service", sampleRate: SR });
    await store.append("b", ramp(0, 1000));
    await store.append("b", ramp(1000, 1000));
    await store.append("b", ramp(2000, 1000));
    const blob = await store.buildPart("b", { part: 2, parts: 3, startSample: 700, endSample: 2300 });
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const pcm = new Int16Array(bytes.buffer, WAV_HEADER_BYTES, 1600);
    expect(Array.from(pcm)).toEqual(Array.from(floatToInt16(ramp(700, 1600))));
    expect(new DataView(bytes.buffer).getUint32(40, true)).toBe(3200);
  });

  it("lists newest first and removes a recording with all its chunks", async () => {
    await store.create({ id: "old", startedAt: 1, label: "service", sampleRate: SR });
    await store.create({ id: "new", startedAt: 2, label: "ring-test", sampleRate: SR });
    await store.append("old", ramp(0, 10));
    expect((await store.list()).map((r) => r.id)).toEqual(["new", "old"]);
    await store.remove("old");
    expect((await store.list()).map((r) => r.id)).toEqual(["new"]);
    await expect(store.buildPart("old", { part: 1, parts: 1, startSample: 0, endSample: 10 })).rejects.toThrow("not found");
  });

  it("refuses to append to a recording that does not exist", async () => {
    await expect(store.append("nope", ramp(0, 10))).rejects.toThrow("not found");
  });
});
