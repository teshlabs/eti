import type { CalibrationRecord } from "./calibration";
import { MAX_COUNT, UNSPLIT_DRUMS } from "./inputs";
import { canonicalRole } from "@eti/knowledge";
import { sanitiseMixer, type MixerRecord } from "./mixer-setup";
import type { RoomRecord } from "./room-store";
import { defaultInputs, type InputsRecord } from "./setup";
import { newSetupId, cleanName, DEFAULT_SETUP_NAME, type Setup } from "./setups";

/**
 * Before setups, a church had one setup record with old role counts, one mixer record, one room
 * and one calibration, all in the settings store. This reads that shape into the new one. It is
 * pure so the same code runs inside the database upgrade and in tests; the old rows are left in
 * place and never deleted.
 */

const LEGACY_TO_ITEM: Readonly<Record<string, string>> = {
  backing: "backing-voices",
  choir: "choir",
  keys: "keys",
  piano: "keys",
  organ: "organ",
  talking: "talking-drum",
  perc: "congas",
  bass: "bass-guitar",
  guitar: "electric-guitar",
  violin: "violin",
  horns: "saxophone",
  tops: "main-speakers",
  subs: "subwoofers",
  monitors: "stage-monitors",
};

export interface LegacyRows {
  setup?: unknown;
  mixer?: unknown;
  room?: unknown;
  calibration?: unknown;
}

function num(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? Math.max(0, Math.min(MAX_COUNT, Math.round(value))) : 0;
}

/** Old role counts to catalogue counts. Pastor and lead become the one Main voice; the old Drum kit cannot be split by guessing. */
export function legacyInputs(raw: unknown, now: number): InputsRecord {
  const base = defaultInputs(now);
  if (typeof raw !== "object" || raw === null) return base;
  const old = (raw as { counts?: Record<string, unknown>; extras?: unknown }).counts ?? {};
  const counts: Record<string, number> = {};
  const add = (id: string, n: number): void => {
    if (n > 0) counts[id] = Math.min(MAX_COUNT, (counts[id] ?? 0) + n);
  };
  // A church that had either a pastor mic or a lead mic has a main voice. One with neither still gets one: it is the only thing pre-filled.
  counts["main-voice"] = 1;
  for (const [role, id] of Object.entries(LEGACY_TO_ITEM)) add(id, num(old[role]));
  add(UNSPLIT_DRUMS.id, num(old["kit"]));
  const extras = Array.isArray((raw as { extras?: unknown }).extras)
    ? ((raw as { extras: unknown[] }).extras as Array<Record<string, unknown>>)
        .filter((e) => e && typeof e["id"] === "string" && typeof e["name"] === "string" && typeof e["count"] === "number")
        .map((e) => ({ id: e["id"] as string, name: (e["name"] as string).slice(0, 30), count: num(e["count"]) }))
    : [];
  return { counts, connections: {}, extras, updatedAt: now };
}

export function legacyName(raw: unknown): string {
  const name = typeof raw === "object" && raw !== null ? (raw as { churchName?: unknown }).churchName : null;
  return cleanName(typeof name === "string" ? name : "", DEFAULT_SETUP_NAME);
}

/** The one setup that the old single record becomes, named after the old church name. */
export function legacyToSetup(rows: LegacyRows, now: number): Setup {
  const inputs = legacyInputs(rows.setup, now);
  let mixer: MixerRecord = sanitiseMixer(rows.mixer, inputs);
  // The old map keeps its channel numbers (they are the desk's), only the role names change.
  mixer = { ...mixer, channels: mixer.channels.map((c) => ({ ...c, role: canonicalRole(c.role) })) };
  const calibration = rows.calibration && typeof (rows.calibration as CalibrationRecord).offsetDb === "number" ? (rows.calibration as CalibrationRecord) : null;
  const savedAt = typeof (rows.setup as { updatedAt?: unknown } | undefined)?.updatedAt === "number" ? ((rows.setup as { updatedAt: number }).updatedAt) : now;
  return {
    id: newSetupId(now),
    name: legacyName(rows.setup),
    venue: "church",
    mainWord: "Main",
    createdAt: savedAt,
    updatedAt: now,
    configured: rows.setup !== undefined,
    inputs,
    mixer,
    room: rows.room && typeof rows.room === "object" ? (rows.room as RoomRecord) : null,
    calibration,
    balance: null,
  };
}

export function hasLegacyRows(rows: LegacyRows): boolean {
  return rows.setup !== undefined || rows.mixer !== undefined || rows.room !== undefined || rows.calibration !== undefined;
}
