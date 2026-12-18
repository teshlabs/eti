import type { Activity } from "./activity";
/**
 * The church instrument contract. One hierarchy (family, instrument, part) that every package
 * and screen reads, and the one shape in which a frame of recognition is reported. Nothing else
 * keeps its own list of instruments. Each entry declares the deepest level Etí can report for it
 * today (`reach`); the evidence work raises that, the contract does not change.
 */

export type Depth = "family" | "instrument" | "part";
export const DEPTHS: readonly Depth[] = ["family", "instrument", "part"];
const DEPTH_RANK: Record<Depth, number> = { family: 0, instrument: 1, part: 2 };

export const FAMILIES = ["voices", "keys", "guitars", "bass", "drums", "percussion", "horns", "woodwind", "strings", "other"] as const;
export type FamilyId = (typeof FAMILIES)[number];

export const FAMILY_WORDS: Record<FamilyId, string> = {
  voices: "Voices",
  keys: "Keys",
  guitars: "Guitars",
  bass: "Bass",
  drums: "Drums",
  percussion: "Percussion",
  horns: "Horns",
  woodwind: "Woodwind",
  strings: "Strings",
  other: "Other",
};

export interface InstrumentNode {
  /** Stable id, unique across the whole hierarchy. Families use their family id. */
  id: string;
  family: FamilyId;
  depth: Depth;
  /** Parent node id; null for a family. */
  parent: string | null;
  /** Plain words for the volunteer. */
  label: string;
  /** Deepest depth Etí can honestly report for this entry today, counted from this node's own depth. */
  reach: Depth;
}

type Seed = readonly [id: string, label: string, parts?: ReadonlyArray<readonly [string, string]>];

const FAMILY_TREE: Record<FamilyId, readonly Seed[]> = {
  voices: [
    ["lead-vocal", "Lead vocal"],
    ["backing-vocals", "Backing vocals"],
    ["choir", "Choir"],
    ["congregation-singing", "Congregation singing"],
    ["speech", "Speech", [["preaching", "Preaching"], ["announcements", "Announcements"], ["prayer-speech", "Prayer"]]],
  ],
  keys: [
    ["acoustic-piano", "Piano"],
    ["electric-piano", "Electric piano"],
    ["organ", "Organ", [["pipe-organ", "Pipe organ"], ["drawbar-organ", "Drawbar organ"]]],
    ["synth-pad", "Synth pad and strings"],
    ["synth-lead", "Synth lead"],
  ],
  guitars: [
    ["acoustic-guitar", "Acoustic guitar"],
    ["electric-guitar", "Electric guitar", [["guitar-rhythm", "Rhythm guitar"], ["guitar-lead", "Lead guitar"]]],
  ],
  bass: [
    ["electric-bass", "Bass guitar"],
    ["synth-bass", "Synth or keyboard bass"],
  ],
  drums: [
    ["kit", "Drum kit", [["kick", "Kick"], ["snare", "Snare"], ["hi-hat", "Hi-hat"], ["toms", "Toms"], ["cymbals", "Cymbals"], ["crash", "Crash"], ["ride", "Ride"]]],
    ["electronic-kit", "Electronic kit and drum machine"],
  ],
  percussion: [
    ["congas", "Congas"],
    ["bongos", "Bongos"],
    ["djembe", "Djembe"],
    ["cajon", "Cajon"],
    ["tambourine", "Tambourine"],
    ["shaker", "Shaker"],
    ["shekere", "Shekere"],
    ["maracas", "Maracas"],
    ["agogo-cowbell", "Agogo and cowbell"],
    ["gong", "Gong"],
    ["talking-drum", "Talking drum", [["dundun", "Dundun"], ["gangan", "Gangan"]]],
    ["hand-drum", "Other hand drums"],
  ],
  horns: [
    ["trumpet", "Trumpet"],
    ["trombone", "Trombone"],
    ["saxophone", "Saxophone", [["alto-sax", "Alto saxophone"], ["tenor-sax", "Tenor saxophone"]]],
    ["flugelhorn", "Flugelhorn"],
  ],
  woodwind: [
    ["flute", "Flute"],
    ["clarinet", "Clarinet"],
  ],
  strings: [
    ["violin", "Violin"],
    ["viola", "Viola"],
    ["cello", "Cello"],
    ["double-bass", "Double bass"],
  ],
  other: [
    ["harmonica", "Harmonica"],
    ["accordion", "Accordion"],
    ["playback", "Playback and backing tracks"],
    ["clapping", "Congregation clapping"],
    ["crowd", "Crowd"],
  ],
};

/**
 * Deepest level each entry can be reported at today. Families are always reportable at their own
 * level; anything not listed here reaches the instrument level. Raised by the evidence work.
 */
const REACH_OVERRIDES: Record<string, Depth> = {
  // Today's rules hear "kit" as a whole; parts need the trained head and the signal physics.
  kit: "instrument",
};

function build(): InstrumentNode[] {
  const nodes: InstrumentNode[] = [];
  for (const family of FAMILIES) {
    nodes.push({ id: family, family, depth: "family", parent: null, label: FAMILY_WORDS[family], reach: "family" });
    for (const [id, label, parts] of FAMILY_TREE[family]) {
      nodes.push({ id, family, depth: "instrument", parent: family, label, reach: REACH_OVERRIDES[id] ?? "instrument" });
      for (const [partId, partLabel] of parts ?? []) {
        nodes.push({ id: partId, family, depth: "part", parent: id, label: partLabel, reach: "part" });
      }
    }
  }
  return nodes;
}

export const INSTRUMENT_NODES: readonly InstrumentNode[] = build();
const BY_ID = new Map(INSTRUMENT_NODES.map((n) => [n.id, n]));

export function instrumentNode(id: string): InstrumentNode | undefined {
  return BY_ID.get(id);
}

export function childrenOf(id: string): InstrumentNode[] {
  return INSTRUMENT_NODES.filter((n) => n.parent === id);
}

/** The chain from the family down to this node, inclusive. Empty when the id is unknown. */
export function pathTo(id: string): InstrumentNode[] {
  const out: InstrumentNode[] = [];
  let at = BY_ID.get(id);
  while (at) {
    out.unshift(at);
    at = at.parent ? BY_ID.get(at.parent) : undefined;
  }
  return out;
}

/** The node's own depth is never deeper than what it can reach. */
export function deepestReportable(id: string): Depth | null {
  const n = BY_ID.get(id);
  return n ? (DEPTH_RANK[n.reach] >= DEPTH_RANK[n.depth] ? n.reach : n.depth) : null;
}

/** One entry of a frame report. */
export interface InstrumentDetection {
  /** A node id from INSTRUMENT_NODES, at the depth the evidence supports. */
  id: string;
  depth: Depth;
  /** Calibrated 0 to 1. The interim rules give a rule score, flagged by `calibrated: false`. */
  confidence: number;
  /** Level in the mix in dB relative to the loudest thing heard, 0 or below; null when not measured. */
  levelDb: number | null;
  /** False until the probabilities have been calibrated against the bench. */
  calibrated: boolean;
}

/**
 * What is reported for each frame. `playing` lists what Etí is willing to claim, each at the
 * deepest level its confidence supports. `unsure` lists families where something was heard but
 * not enough to claim an entry ("not sure"). `unknown` is true when the recogniser cannot judge
 * the frame at all (no model yet, or a covered microphone), so a screen never reads silence into it.
 */
export interface InstrumentFrame {
  timeSeconds: number;
  playing: InstrumentDetection[];
  unsure: FamilyId[];
  unknown: boolean;
  /**
   * What kind of sound the frame was, when the room gate ran (activity.ts). "room-noise" and
   * "silence" frames name nothing. Absent on frames from before the gate, or with it switched off.
   */
  heard?: Activity;
}

export const emptyFrame = (timeSeconds = 0, unknown = true): InstrumentFrame => ({ timeSeconds, playing: [], unsure: [], unknown });

/** Cut a detection back to a shallower depth, walking up the hierarchy. Never goes deeper. */
export function atDepth(detection: InstrumentDetection, depth: Depth): InstrumentDetection {
  if (DEPTH_RANK[detection.depth] <= DEPTH_RANK[depth]) return detection;
  const hit = pathTo(detection.id).find((n) => n.depth === depth);
  return hit ? { ...detection, id: hit.id, depth } : detection;
}

/** Check a frame against the contract; returns problems, empty when valid. Used by tests and by the replay tool. */
export function validateFrame(frame: InstrumentFrame): string[] {
  const problems: string[] = [];
  const seen = new Set<string>();
  for (const d of frame.playing) {
    const n = BY_ID.get(d.id);
    if (!n) problems.push(`unknown id ${d.id}`);
    else if (n.depth !== d.depth) problems.push(`${d.id} is a ${n.depth}, reported as ${d.depth}`);
    if (seen.has(d.id)) problems.push(`duplicate ${d.id}`);
    seen.add(d.id);
    if (!(d.confidence >= 0 && d.confidence <= 1)) problems.push(`${d.id} confidence out of range`);
    if (d.levelDb !== null && d.levelDb > 0) problems.push(`${d.id} level above the mix`);
  }
  if (frame.unknown && (frame.playing.length > 0 || frame.unsure.length > 0)) problems.push("unknown frame must be empty");
  return problems;
}
