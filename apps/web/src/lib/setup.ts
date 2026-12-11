import { ALL_ITEMS, MAX_COUNT, SPEAKER_IDS, TYPICAL_BAND, UNSPLIT_DRUMS, itemById, type Connection } from "./inputs";

/**
 * Step 1 of setup: what the church has. People add only what they have, so a new setup holds
 * the one Main voice and nothing else. The "Typical church band" quick fill is a shortcut, not
 * a default.
 */

export { MAX_COUNT };

export interface InputsRecord {
  /** Count per catalogue item id. Items at zero are simply absent. */
  counts: Record<string, number>;
  /** For items that can be plugged in or miked: the answer, once given. It changes the advice. */
  connections: Record<string, Connection>;
  /** Things the volunteer added that are not in the catalogue. They count as inputs. */
  extras: Array<{ id: string; name: string; count: number }>;
  updatedAt: number;
}

export function defaultInputs(now = Date.now()): InputsRecord {
  return { counts: { "main-voice": 1 }, connections: {}, extras: [], updatedAt: now };
}

function clamp(n: number): number {
  return Math.max(0, Math.min(MAX_COUNT, Math.round(n)));
}

export function withCount(record: InputsRecord, id: string, count: number): InputsRecord {
  if (record.extras.some((e) => e.id === id)) {
    return { ...record, extras: record.extras.map((e) => (e.id === id ? { ...e, count: clamp(count) } : e)) };
  }
  // The main voice is exactly one input, always: it cannot be counted past one or taken away.
  const single = itemById(id)?.single === true;
  const next = single ? 1 : Math.min(clamp(count), MAX_COUNT);
  const counts = { ...record.counts };
  if (next === 0) delete counts[id];
  else counts[id] = next;
  const connections = { ...record.connections };
  if (next === 0) delete connections[id];
  return { ...record, counts, connections };
}

export function countOf(record: InputsRecord, id: string): number {
  return record.counts[id] ?? record.extras.find((e) => e.id === id)?.count ?? 0;
}

/** True when the church has at least one input from any of these items. */
export function hasAny(record: InputsRecord, ids: readonly string[]): boolean {
  return ids.some((id) => countOf(record, id) > 0);
}

/** Add one more of an item (the first tap on its add button). */
export function withAdded(record: InputsRecord, id: string): InputsRecord {
  return withCount(record, id, countOf(record, id) + 1);
}

export function withConnection(record: InputsRecord, id: string, connection: Connection): InputsRecord {
  if (!itemById(id)?.connectable || countOf(record, id) === 0) return record;
  return { ...record, connections: { ...record.connections, [id]: connection } };
}

/** Add a named extra input. Blank names and repeats are ignored; a repeat just adds one more. */
export function withExtra(record: InputsRecord, rawName: string): InputsRecord {
  const name = rawName.trim().replace(/\s+/g, " ").slice(0, 30);
  if (name === "") return record;
  const existing = record.extras.find((e) => e.name.toLowerCase() === name.toLowerCase());
  if (existing) return withCount(record, existing.id, existing.count + 1);
  const id = `extra-${record.extras.length + 1}-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
  return { ...record, extras: [...record.extras, { id, name, count: 1 }] };
}

/** The "Typical church band" quick fill. It replaces the counts, keeping any answers already given about DI or miked. */
export function withTypicalBand(record: InputsRecord): InputsRecord {
  const counts: Record<string, number> = { ...TYPICAL_BAND };
  // Speakers are not part of a band; keep what was already counted.
  for (const id of SPEAKER_IDS) if (record.counts[id]) counts[id] = record.counts[id] as number;
  const connections: Record<string, Connection> = {};
  for (const [id, c] of Object.entries(record.connections)) if (counts[id]) connections[id] = c;
  return { ...record, counts, connections, extras: record.extras };
}

export function inputTotals(record: InputsRecord): { inputs: number; speakers: number } {
  let inputs = 0;
  let speakers = 0;
  for (const [id, count] of Object.entries(record.counts)) {
    if (SPEAKER_IDS.has(id)) speakers += count;
    else inputs += count;
  }
  for (const e of record.extras) inputs += e.count;
  return { inputs, speakers };
}

/** A line for Home: "11 inputs · 2 main speakers, 1 sub". */
export function inputSummary(record: InputsRecord, mainWord = "Main"): string {
  const { inputs } = inputTotals(record);
  const tops = countOf(record, "main-speakers");
  const subs = countOf(record, "subwoofers");
  const speakerBits = [tops > 0 ? `${tops} ${mainWord.toLowerCase() === "main" ? (tops === 1 ? "main speaker" : "main speakers") : `${mainWord} ${tops === 1 ? "speaker" : "speakers"}`}` : "", subs > 0 ? `${subs} ${subs === 1 ? "sub" : "subs"}` : ""].filter(Boolean);
  return [`${inputs} ${inputs === 1 ? "input" : "inputs"}`, speakerBits.join(", ")].filter(Boolean).join(" · ");
}

/** The drum inputs that came from the old single "Drum kit" and are still unsplit. Setup asks the volunteer to name the mics. */
export function drumsNeedSplit(record: InputsRecord): boolean {
  return countOf(record, UNSPLIT_DRUMS.id) > 0;
}

/** Checks the loaded value is something this version can use; damaged records fall back to the default. */
export function sanitiseInputs(value: unknown): InputsRecord {
  if (typeof value !== "object" || value === null) return defaultInputs();
  const v = value as Partial<InputsRecord>;
  const counts: Record<string, number> = {};
  if (v.counts && typeof v.counts === "object") {
    for (const item of [...ALL_ITEMS, UNSPLIT_DRUMS]) {
      const n = (v.counts as Record<string, unknown>)[item.id];
      if (typeof n === "number" && Number.isFinite(n)) {
        const c = Math.min(clamp(n), item.single ? 1 : MAX_COUNT);
        if (c > 0) counts[item.id] = c;
      }
    }
  }
  const connections: Record<string, Connection> = {};
  if (v.connections && typeof v.connections === "object") {
    for (const [id, c] of Object.entries(v.connections)) if ((c === "di" || c === "miked") && itemById(id)?.connectable && counts[id]) connections[id] = c;
  }
  const extras = Array.isArray(v.extras)
    ? v.extras.filter((e) => e && typeof e.id === "string" && typeof e.name === "string" && typeof e.count === "number").map((e) => ({ id: e.id, name: e.name.slice(0, 30), count: clamp(e.count) }))
    : [];
  return { counts, connections, extras, updatedAt: typeof v.updatedAt === "number" ? v.updatedAt : Date.now() };
}
