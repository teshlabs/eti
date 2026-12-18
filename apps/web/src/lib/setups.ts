import type { BalanceTemplates } from "@eti/engine";
import type { CalibrationRecord } from "./calibration";
import { defaultMixer, mixerLine, sanitiseMixer, type MixerRecord } from "./mixer-setup";
import type { RoomRecord } from "./room-store";
import { defaultInputs, inputSummary, sanitiseInputs, type InputsRecord } from "./setup";
import { isMainWord, isVenue, type MainWord, type VenueType } from "./venue";

/**
 * A saved setup is one place Etí listens in: "Main church", "Youth hall", "Lagos branch". It holds
 * everything about that place and refers to nothing outside itself, so a later account system can
 * sync it as one piece. Its service history lives in the services store, each service pointing back
 * with `setupId`.
 */

export interface Setup {
  /** Stable for the life of the setup, and kept by a copy of it only on the original. */
  id: string;
  name: string;
  venue: VenueType;
  /** What this place calls the main speakers. Every sentence uses it. */
  mainWord: MainWord;
  createdAt: number;
  updatedAt: number;
  /** True once the volunteer has been through Setup, so Home stops asking them to. */
  configured: boolean;
  inputs: InputsRecord;
  mixer: MixerRecord;
  room: RoomRecord | null;
  /** The level offset for the phone in this place. Null until calibrated. */
  calibration: CalibrationRecord | null;
  /** What the band sounds like through this PA in this room, taught in the line check. Null until taught. */
  balance: BalanceTemplates | null;
}

export const DEFAULT_SETUP_NAME = "My church";
export const NAME_LIMIT = 40;
export const CURRENT_SETUP_KEY = "current-setup";

export function cleanName(raw: string, fallback = DEFAULT_SETUP_NAME): string {
  const name = raw.trim().replace(/\s+/g, " ").slice(0, NAME_LIMIT);
  return name === "" ? fallback : name;
}

let counter = 0;
/** An id that is unique on this phone and, with the random part, very unlikely to repeat on another phone that later syncs. */
export function newSetupId(now = Date.now()): string {
  counter += 1;
  const random = Math.floor(Math.random() * 0x7fffffff).toString(36);
  return `s-${now.toString(36)}-${counter.toString(36)}${random}`;
}

export function newSetup(name = DEFAULT_SETUP_NAME, now = Date.now(), over: Partial<Pick<Setup, "venue" | "mainWord" | "calibration">> = {}): Setup {
  const inputs = defaultInputs(now);
  return {
    id: newSetupId(now),
    name: cleanName(name),
    venue: over.venue ?? "church",
    mainWord: over.mainWord ?? "Main",
    createdAt: now,
    updatedAt: now,
    configured: false,
    inputs,
    mixer: defaultMixer(inputs, now),
    room: null,
    calibration: over.calibration ?? null,
    balance: null,
  };
}

/** "Copy this setup": everything but the id, the dates and the name. History stays with the original. */
export function duplicateSetup(source: Setup, existing: readonly Setup[], now = Date.now()): Setup {
  const copy: Setup = structuredClone(source);
  copy.id = newSetupId(now);
  copy.name = uniqueName(`${source.name} copy`, existing);
  copy.createdAt = now;
  copy.updatedAt = now;
  copy.configured = true;
  // Templates are the sound of one PA in one room; a copy is usually for another, so it is taught again.
  copy.balance = null;
  return copy;
}

/** A name nobody else is using: "Youth hall copy", then "Youth hall copy 2". */
export function uniqueName(wanted: string, existing: readonly Setup[]): string {
  const taken = new Set(existing.map((s) => s.name.toLowerCase()));
  const base = cleanName(wanted).slice(0, NAME_LIMIT - 3);
  if (!taken.has(base.toLowerCase())) return base;
  for (let n = 2; n < 1000; n++) {
    const candidate = `${base} ${n}`;
    if (!taken.has(candidate.toLowerCase())) return candidate;
  }
  return base;
}

export function renameSetup(setup: Setup, name: string, now = Date.now()): Setup {
  return { ...setup, name: cleanName(name, setup.name), updatedAt: now };
}

/** Repairs a loaded value. Unknown fields are dropped, missing ones get their defaults. */
export function sanitiseSetupRow(value: unknown, now = Date.now()): Setup | null {
  if (typeof value !== "object" || value === null) return null;
  const v = value as Partial<Setup>;
  if (typeof v.id !== "string" || v.id === "") return null;
  const inputs = sanitiseInputs(v.inputs);
  return {
    id: v.id,
    name: cleanName(typeof v.name === "string" ? v.name : ""),
    venue: isVenue(v.venue) ? v.venue : "church",
    mainWord: isMainWord(v.mainWord) ? v.mainWord : "Main",
    createdAt: typeof v.createdAt === "number" ? v.createdAt : now,
    updatedAt: typeof v.updatedAt === "number" ? v.updatedAt : now,
    configured: v.configured === true,
    inputs,
    mixer: sanitiseMixer(v.mixer, inputs),
    room: v.room && typeof v.room === "object" ? (v.room as RoomRecord) : null,
    calibration: v.calibration && typeof v.calibration === "object" && typeof (v.calibration as CalibrationRecord).offsetDb === "number" ? (v.calibration as CalibrationRecord) : null,
    balance: sanitiseBalance(v.balance),
  };
}

/** The line under the setup's name on Home: "11 inputs · 2 main speakers · Behringer XR18". */
export function setupLine(setup: Setup): string {
  const mixer = mixerLine(setup.mixer);
  return `${inputSummary(setup.inputs, setup.mainWord)} · ${mixer}`;
}

export function sortSetups(list: readonly Setup[]): Setup[] {
  return [...list].sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));
}

/** Saved templates are kept only when every part is a finite number and the band counts agree; otherwise the band is taught again. */
export function sanitiseBalance(value: unknown): BalanceTemplates | null {
  if (typeof value !== "object" || value === null) return null;
  const v = value as Partial<BalanceTemplates>;
  if (v.version !== 1 || !Array.isArray(v.noisePower) || !Array.isArray(v.inputs)) return null;
  const finite = (a: unknown): a is number[] => Array.isArray(a) && a.length > 0 && a.every((n) => typeof n === "number" && Number.isFinite(n));
  if (!finite(v.noisePower)) return null;
  const bands = v.noisePower.length;
  // Shapes are optional (templates taught before them have none); bad shapes are dropped, never the input.
  const shapesOk = (s: unknown): s is number[][] => Array.isArray(s) && s.length > 0 && s.every((x) => finite(x) && x.length === bands && x.every((n) => n >= 0));
  const inputs = v.inputs
    .filter((i) => i && typeof i.group === "string" && finite(i.template) && i.template.length === bands && typeof i.learnedAt === "number" && typeof i.refinedBy === "number")
    .map((i) => {
      const { shapes, ...rest } = i;
      return shapesOk(shapes) ? { ...rest, shapes } : rest;
    });
  if (inputs.length === 0) return null;
  const out: BalanceTemplates = { version: 1, noisePower: v.noisePower, inputs };
  if (shapesOk(v.backgroundShapes)) out.backgroundShapes = v.backgroundShapes;
  return out;
}
