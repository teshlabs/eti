/**
 * Step 1 of setup: what the church has. Every count can be changed; the starting
 * numbers are a typical Lagos church band so most volunteers only adjust a few.
 */

export interface SetupItem {
  id: string;
  name: string;
}

export interface SetupGroup {
  title: string;
  items: SetupItem[];
  /** Speakers are counted apart from inputs, so the two totals can be checked against the mixer. */
  speakers?: boolean;
}

export const SETUP_GROUPS: readonly SetupGroup[] = [
  { title: "Voices", items: [{ id: "pastor", name: "Pastor mic" }, { id: "lead", name: "Lead vocal mic" }, { id: "backing", name: "Backing vocal mics" }, { id: "choir", name: "Choir mics" }] },
  { title: "Drums and percussion", items: [{ id: "kit", name: "Drum kit" }, { id: "talking", name: "Talking drum" }, { id: "perc", name: "Congas / percussion" }] },
  { title: "Keys", items: [{ id: "keys", name: "Keyboard" }, { id: "organ", name: "Organ" }, { id: "piano", name: "Piano" }] },
  { title: "Strings and horns", items: [{ id: "bass", name: "Bass guitar" }, { id: "guitar", name: "Guitar" }, { id: "violin", name: "Violin" }, { id: "horns", name: "Sax / trumpet" }] },
  { title: "Speakers", speakers: true, items: [{ id: "tops", name: "Main speakers" }, { id: "subs", name: "Subwoofers" }, { id: "monitors", name: "Stage monitors" }] },
];

export const MAX_COUNT = 24;

export const DEFAULT_CHURCH_NAME = "My church";

export interface SetupRecord {
  /** What the Home screen calls the place: "Main hall", "Lagos branch". */
  churchName: string;
  counts: Record<string, number>;
  /** Things the volunteer added that are not in the list. They count as inputs. */
  extras: Array<{ id: string; name: string; count: number }>;
  updatedAt: number;
}

export const DEFAULT_COUNTS: Readonly<Record<string, number>> = {
  pastor: 1, lead: 1, backing: 4, choir: 0,
  kit: 1, talking: 1, perc: 0,
  keys: 1, organ: 0, piano: 0,
  bass: 1, guitar: 1, violin: 0, horns: 0,
  tops: 2, subs: 1, monitors: 2,
};

export function defaultSetup(now = Date.now()): SetupRecord {
  return { churchName: DEFAULT_CHURCH_NAME, counts: { ...DEFAULT_COUNTS }, extras: [], updatedAt: now };
}

function clamp(n: number): number {
  return Math.max(0, Math.min(MAX_COUNT, Math.round(n)));
}

export function withCount(record: SetupRecord, id: string, count: number): SetupRecord {
  if (record.extras.some((e) => e.id === id)) {
    return { ...record, extras: record.extras.map((e) => (e.id === id ? { ...e, count: clamp(count) } : e)) };
  }
  return { ...record, counts: { ...record.counts, [id]: clamp(count) } };
}

export function countOf(record: SetupRecord, id: string): number {
  return record.counts[id] ?? record.extras.find((e) => e.id === id)?.count ?? 0;
}

/** Add a named extra input. Blank names and repeats are ignored; a repeat just adds one more. */
export function withExtra(record: SetupRecord, rawName: string): SetupRecord {
  const name = rawName.trim().replace(/\s+/g, " ").slice(0, 30);
  if (name === "") return record;
  const existing = record.extras.find((e) => e.name.toLowerCase() === name.toLowerCase());
  if (existing) return withCount(record, existing.id, existing.count + 1);
  const id = `extra-${record.extras.length + 1}-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
  return { ...record, extras: [...record.extras, { id, name, count: 1 }] };
}

const SPEAKER_IDS = new Set(SETUP_GROUPS.filter((g) => g.speakers).flatMap((g) => g.items.map((i) => i.id)));

export function setupTotals(record: SetupRecord): { inputs: number; speakers: number } {
  let inputs = 0;
  let speakers = 0;
  for (const [id, count] of Object.entries(record.counts)) {
    if (SPEAKER_IDS.has(id)) speakers += count;
    else inputs += count;
  }
  for (const e of record.extras) inputs += e.count;
  return { inputs, speakers };
}

/** A line for the Home screen: "11 inputs · 2 tops, 1 sub". */
export function setupSummary(record: SetupRecord): string {
  const { inputs } = setupTotals(record);
  const tops = countOf(record, "tops");
  const subs = countOf(record, "subs");
  const speakerBits = [tops > 0 ? `${tops} ${tops === 1 ? "top" : "tops"}` : "", subs > 0 ? `${subs} ${subs === 1 ? "sub" : "subs"}` : ""].filter(Boolean);
  return [`${inputs} ${inputs === 1 ? "input" : "inputs"}`, speakerBits.join(", ")].filter(Boolean).join(" · ");
}

/** Checks the loaded value is something this version can use; older or damaged records fall back to the default. */
export function sanitiseSetup(value: unknown): SetupRecord {
  const base = defaultSetup(0);
  if (typeof value !== "object" || value === null) return { ...base, updatedAt: Date.now() };
  const v = value as Partial<SetupRecord>;
  const counts: Record<string, number> = { ...DEFAULT_COUNTS };
  if (v.counts && typeof v.counts === "object") {
    for (const id of Object.keys(DEFAULT_COUNTS)) {
      const n = (v.counts as Record<string, unknown>)[id];
      if (typeof n === "number" && Number.isFinite(n)) counts[id] = clamp(n);
    }
  }
  const extras = Array.isArray(v.extras)
    ? v.extras.filter((e) => e && typeof e.id === "string" && typeof e.name === "string" && typeof e.count === "number").map((e) => ({ id: e.id, name: e.name.slice(0, 30), count: clamp(e.count) }))
    : [];
  const name = typeof v.churchName === "string" ? v.churchName.trim().replace(/\s+/g, " ").slice(0, 40) : "";
  return { churchName: name === "" ? DEFAULT_CHURCH_NAME : name, counts, extras, updatedAt: typeof v.updatedAt === "number" ? v.updatedAt : Date.now() };
}

export const SETUP_KEY = "setup";
