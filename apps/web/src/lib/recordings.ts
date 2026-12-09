import { committed, done } from "./db";
import { floatToInt16, wavHeader } from "./wav-encode";

/**
 * Session recordings kept on the phone, so a service can be recorded in full and the
 * file saved for replay tests afterwards. Audio is stored in small chunks as it
 * arrives: a crash or a closed tab loses seconds, not the service, and a two-hour
 * recording never has to sit in memory as one array.
 */

export type RecordingLabel = "service" | "ring-test" | "other";

export const LABELS: Array<{ value: RecordingLabel; text: string }> = [
  { value: "service", text: "Full service" },
  { value: "ring-test", text: "Feedback ring test" },
  { value: "other", text: "Something else" },
];

export interface SessionRecord {
  id: string;
  /** Start time as a timestamp in milliseconds. */
  startedAt: number;
  label: RecordingLabel;
  sampleRate: number;
  /** Samples written so far. */
  samples: number;
  chunkCount: number;
}

/** Longest single file. 30 minutes of 16-bit mono at 48 kHz is about 170 MB, which a phone can build and save. */
export const MAX_PART_SECONDS = 30 * 60;

const pad = (n: number): string => String(n).padStart(2, "0");

/** eti_2026-12-13_1015_service_p1of3.wav, in the phone's local time. */
export function fileName(session: Pick<SessionRecord, "startedAt" | "label">, part: number, parts: number): string {
  const d = new Date(session.startedAt);
  const date = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const time = `${pad(d.getHours())}${pad(d.getMinutes())}`;
  return `eti_${date}_${time}_${session.label}_p${part}of${parts}.wav`;
}

export interface PartPlan {
  /** 1-based. */
  part: number;
  parts: number;
  startSample: number;
  endSample: number;
}

export function planParts(totalSamples: number, sampleRate: number, maxSeconds = MAX_PART_SECONDS): PartPlan[] {
  const perPart = Math.max(1, Math.round(sampleRate * maxSeconds));
  const parts = Math.max(1, Math.ceil(totalSamples / perPart));
  return Array.from({ length: parts }, (_, i) => ({
    part: i + 1,
    parts,
    startSample: i * perPart,
    endSample: Math.min(totalSamples, (i + 1) * perPart),
  }));
}

export interface RecordingStore {
  create(session: Omit<SessionRecord, "samples" | "chunkCount">): Promise<SessionRecord>;
  /** Append the next block of samples. Chunks may be any length. */
  append(sessionId: string, samples: Float32Array): Promise<void>;
  list(): Promise<SessionRecord[]>;
  /** Build one downloadable WAV from a planned part. */
  buildPart(sessionId: string, plan: PartPlan): Promise<Blob>;
  remove(sessionId: string): Promise<void>;
}

export function createRecordingStore(db: IDBDatabase): RecordingStore {
  async function get(id: string): Promise<SessionRecord> {
    const record = await done(db.transaction("sessions").objectStore("sessions").get(id) as IDBRequest<SessionRecord | undefined>);
    if (!record) throw new Error("Recording not found");
    return record;
  }

  return {
    async create(session) {
      const record: SessionRecord = { ...session, samples: 0, chunkCount: 0 };
      const tx = db.transaction("sessions", "readwrite");
      tx.objectStore("sessions").put(record);
      await committed(tx);
      return record;
    },

    async append(sessionId, samples) {
      // One transaction updates the counters and writes the chunk together, so they
      // cannot disagree if the page dies between the two.
      const tx = db.transaction(["sessions", "chunks"], "readwrite");
      const sessions = tx.objectStore("sessions");
      const record = await done(sessions.get(sessionId) as IDBRequest<SessionRecord | undefined>);
      if (!record) throw new Error("Recording not found");
      const pcm = floatToInt16(samples);
      tx.objectStore("chunks").put({ sessionId, index: record.chunkCount, pcm: pcm.buffer });
      sessions.put({ ...record, samples: record.samples + samples.length, chunkCount: record.chunkCount + 1 });
      await committed(tx);
    },

    async list() {
      const all = await done(db.transaction("sessions").objectStore("sessions").getAll() as IDBRequest<SessionRecord[]>);
      return all.sort((a, b) => b.startedAt - a.startedAt);
    },

    async buildPart(sessionId, plan) {
      const record = await get(sessionId);
      const pieces: BlobPart[] = [wavHeader(record.sampleRate, plan.endSample - plan.startSample) as BlobPart];
      const chunks = db.transaction("chunks").objectStore("chunks");
      let chunkStart = 0;
      for (let index = 0; index < record.chunkCount && chunkStart < plan.endSample; index++) {
        const row = await done(chunks.get([sessionId, index]) as IDBRequest<{ pcm: ArrayBuffer } | undefined>);
        if (!row) throw new Error(`Recording is missing chunk ${index}`);
        const length = row.pcm.byteLength / 2;
        const from = Math.max(plan.startSample, chunkStart) - chunkStart;
        const to = Math.min(plan.endSample, chunkStart + length) - chunkStart;
        if (to > from) pieces.push(new Int16Array(row.pcm, from * 2, to - from) as BlobPart);
        chunkStart += length;
      }
      return new Blob(pieces, { type: "audio/wav" });
    },

    async remove(sessionId) {
      const record = await get(sessionId);
      const tx = db.transaction(["sessions", "chunks"], "readwrite");
      tx.objectStore("sessions").delete(sessionId);
      for (let index = 0; index < record.chunkCount; index++) tx.objectStore("chunks").delete([sessionId, index]);
      await committed(tx);
    },
  };
}
