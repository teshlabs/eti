import { upgradeMoment } from "@eti/engine";
import { INSTRUMENTS, MOMENTS, type Instrument, type Moment } from "@eti/ml";
import { committed, done } from "./db";
import { planParts, type PartPlan, type SessionRecord } from "./recordings";

/**
 * Labelling recorded clips. A recording is cut into 30-second segments; a person marks each
 * with the moment they hear and the instruments they can pick out. The labels stay on the
 * phone until exported, and a segment is only exported with a consent reference.
 */

export const SEGMENT_SECONDS = 30;

export interface LabelRecord {
  sessionId: string;
  /** 0-based segment of SEGMENT_SECONDS. */
  segment: number;
  moment: Moment;
  instruments: Instrument[];
  /** A name or code for the church. Only used to keep churches apart in training splits. */
  church: string;
  /** Reference to the signed consent for this recording. Required to export. */
  consent: string;
  savedAt: number;
}

export function segmentCount(session: Pick<SessionRecord, "samples" | "sampleRate">): number {
  return Math.max(1, Math.ceil(session.samples / (session.sampleRate * SEGMENT_SECONDS)));
}

export function segmentPlan(session: Pick<SessionRecord, "samples" | "sampleRate">, segment: number): PartPlan {
  const per = Math.round(session.sampleRate * SEGMENT_SECONDS);
  const start = segment * per;
  return { part: segment + 1, parts: segmentCount(session), startSample: start, endSample: Math.min(session.samples, start + per) };
}

/** eti_2026-12-13_1015_service_s003.wav: the recording's name with the segment number. */
export function clipName(session: Pick<SessionRecord, "startedAt" | "label">, segment: number): string {
  const d = new Date(session.startedAt);
  const pad = (n: number): string => String(n).padStart(2, "0");
  return `eti_${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}_${session.label}_s${String(segment + 1).padStart(3, "0")}.wav`;
}

export interface LabelStore {
  get(sessionId: string, segment: number): Promise<LabelRecord | null>;
  put(label: LabelRecord): Promise<void>;
  forSession(sessionId: string): Promise<LabelRecord[]>;
  all(): Promise<LabelRecord[]>;
  clear(sessionId: string, segment: number): Promise<void>;
}

/** Rows saved before the rework may say sermon or announcements; they open as speaking. Never rewritten. */
export function upgradeLabel(label: LabelRecord): LabelRecord {
  const moment = upgradeMoment(label.moment);
  return moment === null || moment === label.moment ? label : { ...label, moment };
}

export function createLabelStore(db: IDBDatabase): LabelStore {
  const store = (mode: IDBTransactionMode) => db.transaction("labels", mode).objectStore("labels");
  return {
    async get(sessionId, segment) {
      const found = await done(store("readonly").get([sessionId, segment]) as IDBRequest<LabelRecord | undefined>);
      return found ? upgradeLabel(found) : null;
    },
    async put(label) {
      const tx = db.transaction("labels", "readwrite");
      // A plain copy: a reactive proxy from the screen cannot be stored.
      tx.objectStore("labels").put({ ...label, instruments: [...label.instruments] });
      await committed(tx);
    },
    async forSession(sessionId) {
      const all = await done(store("readonly").getAll() as IDBRequest<LabelRecord[]>);
      return all.filter((l) => l.sessionId === sessionId).map(upgradeLabel).sort((a, b) => a.segment - b.segment);
    },
    async all() {
      return (await done(store("readonly").getAll() as IDBRequest<LabelRecord[]>)).map(upgradeLabel);
    },
    async clear(sessionId, segment) {
      const tx = db.transaction("labels", "readwrite");
      tx.objectStore("labels").delete([sessionId, segment]);
      await committed(tx);
    },
  };
}

/** Why a label cannot be exported yet, or null when it can. */
export function exportProblem(label: LabelRecord): string | null {
  if (label.church.trim() === "") return "Add the church name or code.";
  if (label.consent.trim() === "") return "Add the consent reference. Clips without consent are never exported.";
  if (!MOMENTS.includes(label.moment)) return "Pick what is happening.";
  return null;
}

function csvCell(value: string): string {
  return /[",\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

/** The table the training notebooks read (training/eti_training/dataset.py). Labels that cannot be exported are left out. */
export function labelsToCsv(labels: readonly LabelRecord[], sessions: readonly SessionRecord[]): { csv: string; skipped: number } {
  const byId = new Map(sessions.map((s) => [s.id, s]));
  const lines = ["path,church,moment,instruments,consent"];
  let skipped = 0;
  for (const label of [...labels].sort((a, b) => (a.sessionId === b.sessionId ? a.segment - b.segment : a.sessionId < b.sessionId ? -1 : 1))) {
    const session = byId.get(label.sessionId);
    if (!session || exportProblem(label) !== null) {
      skipped++;
      continue;
    }
    const known = label.instruments.filter((i) => INSTRUMENTS.includes(i));
    lines.push([clipName(session, label.segment), label.church.trim(), label.moment, known.join("|"), label.consent.trim()].map(csvCell).join(","));
  }
  return { csv: lines.join("\n") + "\n", skipped };
}

export function progress(session: Pick<SessionRecord, "samples" | "sampleRate">, labels: readonly LabelRecord[]): { done: number; total: number } {
  return { done: labels.length, total: segmentCount(session) };
}

export { planParts };
