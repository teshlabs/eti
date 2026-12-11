import { ALL_INPUT_ROLES, FLAGS, METRICS, PROBLEMS } from "@eti/knowledge";
import { getProfile } from "@eti/mixers";
import { INSTRUMENTS, MOMENTS, type Instrument, type Moment } from "@eti/ml";

/**
 * What the app sends. A compact description of the situation, never audio and never a name or any
 * free text the volunteer typed: channels go as a number and a role only. Anything outside this
 * shape is refused, so the Worker never forwards something it did not mean to.
 */

export interface BrainRequest {
  deviceId: string;
  /** "live" for a short answer during service, "report" for the after-service summary. */
  kind: "live" | "report";
  moment: Moment | null;
  /** 0 to 1, the listen guard's confidence. */
  confidence: number;
  metrics: Record<string, number | null>;
  flags: Record<string, boolean>;
  instruments: Partial<Record<Instrument, boolean | null>>;
  /** Problems the engine has measured and is holding, with their severity (1 to 4). */
  active: Array<{ problem: string; severity: number }>;
  mixer: {
    profileId: string;
    gear: { geq: boolean; subAux: boolean; comp: boolean };
    channels: Array<{ n: number; role: string }>;
    /** Stage monitors counted in Setup. Without any, no monitor-send advice is accepted. Absent means none. */
    stageMonitors?: number;
  };
  /** What happened to fixes already tried, so the next suggestion differs. */
  recent: Array<{ problem: string; result: "helped" | "no-change" | "worse" }>;
}

export const MAX_BODY_BYTES = 16 * 1024;
const ROLES: readonly string[] = ALL_INPUT_ROLES;
const PROBLEM_IDS = new Set(PROBLEMS.map((p) => p.id));

export type Parsed<T> = { ok: true; value: T } | { ok: false; error: string };

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

export function parseRequest(raw: unknown): Parsed<BrainRequest> {
  const fail = (error: string): Parsed<BrainRequest> => ({ ok: false, error });
  if (!isObject(raw)) return fail("The request must be a JSON object.");
  const allowed = new Set(["deviceId", "kind", "moment", "confidence", "metrics", "flags", "instruments", "active", "mixer", "recent"]);
  for (const key of Object.keys(raw)) if (!allowed.has(key)) return fail(`Unknown field ${key}.`);

  const { deviceId, kind, moment, confidence } = raw;
  if (typeof deviceId !== "string" || !/^[A-Za-z0-9_-]{16,64}$/.test(deviceId)) return fail("deviceId must be 16 to 64 letters, digits, - or _.");
  if (kind !== "live" && kind !== "report") return fail("kind must be live or report.");
  if (moment !== null && !(typeof moment === "string" && (MOMENTS as readonly string[]).includes(moment))) return fail("moment is not one of the known moments.");
  if (typeof confidence !== "number" || !Number.isFinite(confidence) || confidence < 0 || confidence > 1) return fail("confidence must be between 0 and 1.");

  const metrics: Record<string, number | null> = {};
  if (!isObject(raw["metrics"])) return fail("metrics must be an object.");
  for (const [k, v] of Object.entries(raw["metrics"])) {
    if (!(k in METRICS)) return fail(`Unknown metric ${k}.`);
    if (v !== null && !(typeof v === "number" && Number.isFinite(v))) return fail(`Metric ${k} must be a number or null.`);
    metrics[k] = v;
  }

  const flags: Record<string, boolean> = {};
  if (!isObject(raw["flags"])) return fail("flags must be an object.");
  for (const [k, v] of Object.entries(raw["flags"])) {
    if (!(k in FLAGS)) return fail(`Unknown flag ${k}.`);
    if (typeof v !== "boolean") return fail(`Flag ${k} must be true or false.`);
    flags[k] = v;
  }

  const instruments: Partial<Record<Instrument, boolean | null>> = {};
  if (!isObject(raw["instruments"])) return fail("instruments must be an object.");
  for (const [k, v] of Object.entries(raw["instruments"])) {
    if (!(INSTRUMENTS as readonly string[]).includes(k)) return fail(`Unknown instrument ${k}.`);
    if (v !== null && typeof v !== "boolean") return fail(`Instrument ${k} must be true, false or null.`);
    instruments[k as Instrument] = v;
  }

  if (!Array.isArray(raw["active"]) || raw["active"].length > 12) return fail("active must be a list of at most 12.");
  const active: BrainRequest["active"] = [];
  for (const a of raw["active"]) {
    if (!isObject(a) || typeof a["problem"] !== "string" || !PROBLEM_IDS.has(a["problem"])) return fail("active names a problem that is not in the bank.");
    const severity = a["severity"];
    if (typeof severity !== "number" || !Number.isInteger(severity) || severity < 1 || severity > 4) return fail("severity must be 1 to 4.");
    active.push({ problem: a["problem"], severity });
  }

  const m = raw["mixer"];
  if (!isObject(m)) return fail("mixer must be an object.");
  if (typeof m["profileId"] !== "string" || getProfile(m["profileId"]) === undefined) return fail("mixer.profileId is not a known profile.");
  const gear = m["gear"];
  if (!isObject(gear) || typeof gear["geq"] !== "boolean" || typeof gear["subAux"] !== "boolean" || typeof gear["comp"] !== "boolean") return fail("mixer.gear needs geq, subAux and comp as true or false.");
  const monitors = m["stageMonitors"];
  if (monitors !== undefined && (typeof monitors !== "number" || !Number.isInteger(monitors) || monitors < 0 || monitors > 8)) return fail("mixer.stageMonitors must be a whole number from 0 to 8.");
  if (!Array.isArray(m["channels"]) || m["channels"].length > 64) return fail("mixer.channels must be a list of at most 64.");
  const channels: BrainRequest["mixer"]["channels"] = [];
  for (const c of m["channels"]) {
    if (!isObject(c) || typeof c["n"] !== "number" || !Number.isInteger(c["n"]) || c["n"] < 1 || c["n"] > 64) return fail("A channel needs a number from 1 to 64.");
    if (typeof c["role"] !== "string" || !ROLES.includes(c["role"])) return fail("A channel has an unknown role.");
    channels.push({ n: c["n"], role: c["role"] });
  }

  if (!Array.isArray(raw["recent"]) || raw["recent"].length > 12) return fail("recent must be a list of at most 12.");
  const recent: BrainRequest["recent"] = [];
  for (const r of raw["recent"]) {
    if (!isObject(r) || typeof r["problem"] !== "string" || !PROBLEM_IDS.has(r["problem"])) return fail("recent names a problem that is not in the bank.");
    if (r["result"] !== "helped" && r["result"] !== "no-change" && r["result"] !== "worse") return fail("recent result must be helped, no-change or worse.");
    recent.push({ problem: r["problem"], result: r["result"] });
  }

  return {
    ok: true,
    value: {
      deviceId,
      kind,
      moment: moment as Moment | null,
      confidence,
      metrics,
      flags,
      instruments,
      active,
      mixer: { profileId: m["profileId"], gear: { geq: gear["geq"], subAux: gear["subAux"], comp: gear["comp"] }, channels, ...(typeof monitors === "number" ? { stageMonitors: monitors } : {}) },
      recent,
    },
  };
}
