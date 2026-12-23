import type { Moment } from "@eti/ml";
import type { AnalysisFrame, InstrumentState } from "@eti/engine";
import { countOf, hasAny, type InputsRecord } from "./setup";
import { TOLERANCE_DB, kickWord, toneView } from "./tone";

/**
 * The meter rows on the Live screen: low end, voices and band, only for what was counted in
 * Setup. A row says Good, Too quiet or Too loud only when something was really measured for
 * it. Etí cannot yet separate one instrument's level from the mix, so anything else says
 * whether it is playing at all, and otherwise "Not sure". That is the honest answer.
 */

export type RowState = "Good" | "Too quiet" | "Too loud" | "Not playing" | "Not sure" | "Nothing playing";

export interface MeterRow {
  id: string;
  name: string;
  state: RowState;
  /** Bar fill and the good zone, 0 to 100, only when a real level was measured. */
  bar: { level: number; zoneLeft: number; zoneWidth: number } | null;
  /** One short sentence for the Learn screen and for rows that cannot be judged. */
  note: string | null;
}

export interface RowGroup {
  title: string;
  rows: MeterRow[];
}

interface RowDef {
  id: string;
  name: string;
  /** The catalogue items that put this row on screen. */
  items: readonly string[];
  /** What Etí listens for to tell whether it is playing. Any one of these counts. */
  /** Church instrument entries (packages/ml/src/instruments.ts) whose playing means this row is playing. */
  hears: readonly string[];
}

const clamp = (n: number, lo = 0, hi = 100): number => Math.max(lo, Math.min(hi, n));

const VOICES: RowDef[] = [
  { id: "main-voice", name: "Main voice", items: ["main-voice"], hears: ["speech", "lead-vocal"] },
  { id: "backing", name: "Backing voices", items: ["backing-voices"], hears: ["backing-vocals"] },
  { id: "choir", name: "Choir", items: ["choir"], hears: ["choir"] },
];
const BAND: RowDef[] = [
  { id: "keys", name: "Keyboard or piano", items: ["keys"], hears: ["acoustic-piano", "electric-piano", "synth-pad", "synth-lead"] },
  { id: "organ", name: "Organ", items: ["organ"], hears: ["organ"] },
  { id: "kit", name: "Drums", items: ["kick", "snare", "hihat", "toms", "overheads", "drums-unsplit"], hears: ["drums"] },
  { id: "talking", name: "Talking drum", items: ["talking-drum"], hears: ["talking-drum"] },
  { id: "perc", name: "Percussion", items: ["congas", "djembe", "shekere"], hears: ["percussion"] },
  { id: "guitar", name: "Guitar", items: ["electric-guitar", "acoustic-guitar"], hears: ["guitars"] },
  { id: "violin", name: "Violin and cello", items: ["violin", "cello"], hears: ["strings"] },
  { id: "horns", name: "Brass and wind", items: ["trumpet", "saxophone", "trombone", "flute"], hears: ["horns", "woodwind"] },
];

function presence(def: RowDef, instruments: readonly InstrumentState[] | null): MeterRow {
  const found = def.hears.map((h) => instruments?.find((i) => i.id === h)).filter((i): i is InstrumentState => i !== undefined);
  const base = { id: def.id, name: def.name, bar: null };
  // Only the pitch glide tells a talking drum from other drums, so its absence is never a sure "Not playing".
  if (def.hears.length === 1 && def.hears[0] === "talking-drum" && !found.some((i) => i.present === true)) return { ...base, state: "Not sure", note: "Etí hears a talking drum only when it bends its pitch." };
  if (found.length === 0 || found.every((i) => i.present === null)) return { ...base, state: "Not sure", note: "Etí is not listening for this yet." };
  if (found.some((i) => i.present === true)) return { ...base, state: "Not sure", note: "Playing. Etí cannot tell how loud it is on its own yet." };
  return { ...base, state: "Not playing", note: null };
}

export function liveRows(input: { setup: InputsRecord; instruments: readonly InstrumentState[] | null; frame: AnalysisFrame | null; programPresent?: boolean; moment?: Moment | null }): RowGroup[] {
  const { setup, instruments, frame } = input;
  const idle = input.programPresent === false;
  // With nothing playing a row can only say so: not "Not playing" for one input, as if the rest were, and no level.
  const quiet = (rows: MeterRow[]): MeterRow[] => (idle ? rows.map((r) => ({ ...r, state: "Nothing playing" as const, bar: null, note: null })) : rows);
  const has = (id: string): boolean => countOf(setup, id) > 0;
  const named = (def: RowDef): MeterRow => {
    const row = presence(def, instruments);
    // Backing voices are counted in Setup, so the number goes in the name.
    return def.id === "backing" ? { ...row, name: `Backing voices (${countOf(setup, "backing-voices")})` } : row;
  };

  const tone = frame ? toneView(frame.bands.centres, frame.bands.levelsDb, input.moment ?? null) : null;
  const boom = tone?.zones[0] ?? null;
  const rows: RowGroup[] = [];

  const low: MeterRow[] = [];
  if (has("subwoofers")) {
    if (boom === null) low.push({ id: "subs", name: "Subwoofers", state: "Not sure", bar: null, note: "Waiting for sound." });
    else {
      // Centre the good zone on the target and give it the same width as the tolerance, so the bar reads like the design.
      const level = clamp(50 + boom.deviationDb * 4);
      low.push({
        id: "subs",
        name: "Subwoofers",
        state: boom.status === "high" ? "Too loud" : boom.status === "low" ? "Too quiet" : "Good",
        bar: { level, zoneLeft: 50 - TOLERANCE_DB * 4, zoneWidth: TOLERANCE_DB * 8 },
        note: null,
      });
    }
  }
  if (hasAny(setup, ["kick", "drums-unsplit"])) {
    const kit = instruments?.find((i) => i.id === "drums");
    if (frame && frame.lowEnd.kickCount > 0) {
      const word = kickWord(frame.lowEnd.punchDb, frame.lowEnd.kickCount);
      low.push({
        id: "kick",
        name: "Kick drum",
        state: word === "Punchy" ? "Good" : "Too quiet",
        bar: { level: clamp((frame.lowEnd.punchDb / 12) * 100), zoneLeft: 50, zoneWidth: 50 },
        note: null,
      });
    } else if (kit?.present === false) low.push({ id: "kick", name: "Kick drum", state: "Not playing", bar: null, note: null });
    else low.push({ id: "kick", name: "Kick drum", state: "Not sure", bar: null, note: "No kick hits heard yet." });
  }
  if (has("bass-guitar")) low.push(presence({ id: "bass", name: "Bass guitar", items: ["bass-guitar"], hears: ["bass"] }, instruments));
  if (low.length > 0) rows.push({ title: "Low end", rows: quiet(low) });

  const voices = VOICES.filter((d) => hasAny(setup, d.items)).map(named);
  if (voices.length > 0) rows.push({ title: "Voices", rows: quiet(voices) });

  const band = BAND.filter((d) => hasAny(setup, d.items)).map(named);
  if (band.length > 0) rows.push({ title: "Band", rows: quiet(band) });
  return rows;
}
