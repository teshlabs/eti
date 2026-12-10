import type { AnalysisFrame, InstrumentState } from "@eti/engine";
import type { Instrument } from "@eti/ml";
import { countOf, type SetupRecord } from "./setup";
import { TOLERANCE_DB, kickWord, toneView } from "./tone";

/**
 * The meter rows on the Live screen: low end, voices and band, only for what was counted in
 * Setup. A row says Good, Too quiet or Too loud only when something was really measured for
 * it. Etí cannot yet separate one instrument's level from the mix, so anything else says
 * whether it is playing at all, and otherwise "Not sure". That is the honest answer.
 */

export type RowState = "Good" | "Too quiet" | "Too loud" | "Not playing" | "Not sure";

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
  /** What Etí listens for to tell whether it is playing. */
  hears: Instrument;
}

const clamp = (n: number, lo = 0, hi = 100): number => Math.max(lo, Math.min(hi, n));

const VOICES: RowDef[] = [
  { id: "pastor", name: "Pastor mic", hears: "speech" },
  { id: "lead", name: "Lead vocal", hears: "singing" },
  { id: "backing", name: "Backing vocals", hears: "singing" },
  { id: "choir", name: "Choir", hears: "choir" },
];
const BAND: RowDef[] = [
  { id: "keys", name: "Keyboard", hears: "keys" },
  { id: "organ", name: "Organ", hears: "organ" },
  { id: "piano", name: "Piano", hears: "piano" },
  { id: "kit", name: "Drum kit", hears: "kit" },
  { id: "talking", name: "Talking drum", hears: "talking" },
  { id: "perc", name: "Percussion", hears: "perc" },
  { id: "guitar", name: "Guitar", hears: "guitar" },
  { id: "violin", name: "Violin", hears: "violin" },
  { id: "horns", name: "Sax and trumpet", hears: "horns" },
];

function presence(def: RowDef, instruments: readonly InstrumentState[] | null): MeterRow {
  const found = instruments?.find((i) => i.id === def.hears);
  const base = { id: def.id, name: def.name, bar: null };
  if (def.hears === "talking") return { ...base, state: "Not sure", note: "Etí cannot pick out a talking drum yet." };
  if (!found || found.present === null) return { ...base, state: "Not sure", note: "Etí is not listening for this yet." };
  if (found.present === false) return { ...base, state: "Not playing", note: null };
  return { ...base, state: "Not sure", note: "Playing. Etí cannot tell how loud it is on its own yet." };
}

export function liveRows(input: { setup: SetupRecord; instruments: readonly InstrumentState[] | null; frame: AnalysisFrame | null }): RowGroup[] {
  const { setup, instruments, frame } = input;
  const has = (id: string): boolean => countOf(setup, id) > 0;
  const named = (def: RowDef): MeterRow => {
    const row = presence(def, instruments);
    // Backing vocals are counted in Setup, so the number goes in the name.
    return def.id === "backing" ? { ...row, name: `Backing vocals (${countOf(setup, "backing")})` } : row;
  };

  const tone = frame ? toneView(frame.bands.centres, frame.bands.levelsDb) : null;
  const boom = tone?.zones[0] ?? null;
  const rows: RowGroup[] = [];

  const low: MeterRow[] = [];
  if (has("subs")) {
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
  if (has("kit")) {
    const kit = instruments?.find((i) => i.id === "kit");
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
  if (has("bass")) low.push(presence({ id: "bass", name: "Bass guitar", hears: "bass" }, instruments));
  if (low.length > 0) rows.push({ title: "Low end", rows: low });

  const voices = VOICES.filter((d) => has(d.id)).map(named);
  if (voices.length > 0) rows.push({ title: "Voices", rows: voices });

  const band = BAND.filter((d) => has(d.id)).map(named);
  if (band.length > 0) rows.push({ title: "Band", rows: band });
  return rows;
}
