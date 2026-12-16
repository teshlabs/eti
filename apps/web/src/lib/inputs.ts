/**
 * The catalogue of inputs a church can add. Names are instruments, never the word "mic": the
 * app knows in the background which inputs are microphones. People add only what they have.
 * The role is what the engine calls the input; several items can share a group (every drum
 * input is "kit" to a problem), see packages/knowledge/src/roles.ts.
 */

export type Connection = "di" | "miked";

export interface InputItem {
  id: string;
  /** What the volunteer sees on the add button. */
  name: string;
  /** Name for one channel: "Backing voice", used with a number when there are several. */
  singular: string;
  /** The engine role of every channel this item makes. */
  role: string;
  /** True when the item always has exactly one input and no count (the main voice). */
  single?: boolean;
  /** True when the item can be plugged in or miked, which changes the advice. */
  connectable?: boolean;
  /** Whether the input is a microphone, for the engine only. */
  mic: boolean;
}

export interface InputCategory {
  id: string;
  title: string;
  items: readonly InputItem[];
  /** Speakers are counted apart from inputs, so the two totals can be checked against the mixer. */
  speakers?: boolean;
}

const item = (id: string, name: string, role: string, mic: boolean, extra: Partial<InputItem> = {}): InputItem => ({ id, name, singular: extra.singular ?? name, role, mic, ...extra });

export const INPUT_CATEGORIES: readonly InputCategory[] = [
  {
    id: "voices",
    title: "Voices",
    items: [
      item("main-voice", "Main voice", "main-voice", true, { single: true }),
      item("backing-voices", "Backing voices", "backing", true, { singular: "Backing voice" }),
      item("choir", "Choir", "choir", true),
    ],
  },
  {
    id: "drums",
    title: "Drums",
    items: [
      item("kick", "Kick", "kick", true),
      item("snare", "Snare", "snare", true),
      item("hihat", "Hi-hat", "hihat", true),
      item("toms", "Toms", "toms", true, { singular: "Tom" }),
      item("overheads", "Overheads or cymbals", "overheads", true, { singular: "Overhead" }),
    ],
  },
  {
    id: "keys",
    title: "Keys",
    items: [item("keys", "Keyboard or piano", "keys", false, { connectable: true }), item("organ", "Organ", "organ", false)],
  },
  {
    id: "strings",
    title: "Strings",
    items: [
      item("electric-guitar", "Electric guitar", "electric-guitar", false, { connectable: true }),
      item("acoustic-guitar", "Acoustic guitar", "acoustic-guitar", false, { connectable: true }),
      item("bass-guitar", "Bass guitar", "bass", false, { connectable: true }),
      item("violin", "Violin", "violin", false, { connectable: true }),
      item("cello", "Cello", "cello", true),
    ],
  },
  {
    id: "brass",
    title: "Brass and wind",
    items: [item("trumpet", "Trumpet", "trumpet", true), item("saxophone", "Saxophone", "saxophone", true), item("trombone", "Trombone", "trombone", true), item("flute", "Flute", "flute", true)],
  },
  {
    id: "percussion",
    title: "Percussion",
    items: [item("talking-drum", "Talking drum", "talking", true), item("congas", "Congas", "congas", true), item("djembe", "Djembe", "djembe", true), item("shekere", "Shekere", "shekere", true)],
  },
  {
    id: "playback",
    title: "Playback",
    items: [item("laptop", "Laptop", "laptop", false), item("backing-tracks", "Backing tracks", "backing-tracks", false)],
  },
  {
    id: "speakers",
    title: "Speakers",
    speakers: true,
    items: [item("main-speakers", "Main speakers", "speaker", false), item("subwoofers", "Subwoofers", "subwoofer", false), item("stage-monitors", "Stage monitors", "monitor", false)],
  },
];

export const ALL_ITEMS: readonly InputItem[] = INPUT_CATEGORIES.flatMap((c) => c.items);
export const SPEAKER_IDS: ReadonlySet<string> = new Set(INPUT_CATEGORIES.filter((c) => c.speakers).flatMap((c) => c.items.map((i) => i.id)));
export const itemById = (id: string): InputItem | undefined => ALL_ITEMS.find((i) => i.id === id);

/** Kept only for inputs migrated from the old "Drum kit", which cannot be split by guessing which mics there are. */
export const UNSPLIT_DRUMS: InputItem = item("drums-unsplit", "Drums (not split yet)", "kit", true, { singular: "Drums" });

/** The "Typical church band" quick fill. */
export const TYPICAL_BAND: Readonly<Record<string, number>> = {
  "main-voice": 1,
  "backing-voices": 2,
  keys: 1,
  "bass-guitar": 1,
  kick: 1,
  snare: 1,
  overheads: 2,
  "talking-drum": 1,
};

export const MAX_COUNT = 24;

/** Tapping a Setup chip adds one; past the maximum it is easier to start over than to count up again. */
export function nextChipCount(count: number): number {
  return count >= MAX_COUNT ? 0 : count + 1;
}
