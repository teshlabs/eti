import type { EqBand, FrequencySpec, MixerProfile, SendBus } from "./types";

/**
 * Checks a parsed JSON value against the profile shape. It mirrors profile.schema.json
 * by hand so the package needs no schema library at run time (the Worker and the phone
 * both load it); a test checks the two agree on every shipped profile.
 */

export interface ValidationResult {
  ok: boolean;
  errors: string[];
}

type Obj = Record<string, unknown>;

const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const isStr = (v: unknown): v is string => typeof v === "string" && v.length > 0;

function checkFrequency(v: unknown, path: string, errors: string[]): v is FrequencySpec {
  if (!isObj(v)) {
    errors.push(`${path} must be an object`);
    return false;
  }
  if (v["mode"] === "fixed") {
    if (!isNum(v["hz"]) || v["hz"] <= 0) errors.push(`${path}.hz must be a positive number`);
  } else if (v["mode"] === "sweep") {
    const lo = v["minHz"];
    const hi = v["maxHz"];
    if (!isNum(lo) || !isNum(hi) || lo <= 0 || hi <= lo) errors.push(`${path} needs 0 < minHz < maxHz`);
  } else {
    errors.push(`${path}.mode must be "fixed" or "sweep"`);
  }
  return true;
}

export function validateProfile(value: unknown): ValidationResult {
  const errors: string[] = [];
  if (!isObj(value)) return { ok: false, errors: ["profile must be an object"] };
  const p = value;

  if (p["schemaVersion"] !== 1) errors.push("schemaVersion must be 1");
  if (!isStr(p["id"]) || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(p["id"])) errors.push("id must be lowercase words joined by hyphens");
  for (const key of ["brand", "model", "summary", "notes"] as const) {
    if (typeof p[key] !== "string" || (key !== "notes" && (p[key] as string).length === 0)) errors.push(`${key} must be text`);
  }
  if (!Array.isArray(p["models"]) || p["models"].length === 0 || !p["models"].every(isStr)) errors.push("models must be a list of names");
  if (p["kind"] !== "analog" && p["kind"] !== "digital") errors.push('kind must be "analog" or "digital"');
  if (typeof p["verified"] !== "boolean") errors.push("verified must be true or false");

  const channels = p["channels"];
  if (!isObj(channels) || !Number.isInteger(channels["count"]) || (channels["count"] as number) < 2 || (channels["count"] as number) > 64) {
    errors.push("channels.count must be a whole number from 2 to 64");
  }

  const gain = p["gain"];
  if (!isObj(gain) || !isStr(gain["name"]) || !isNum(gain["minDb"]) || !isNum(gain["maxDb"]) || gain["maxDb"] <= gain["minDb"]) {
    errors.push("gain needs a name and minDb below maxDb");
  }

  const lowCut = p["lowCut"];
  if (!isObj(lowCut) || typeof lowCut["available"] !== "boolean" || (lowCut["type"] !== "switch" && lowCut["type"] !== "sweep")) {
    errors.push("lowCut needs available and type");
  } else if (lowCut["available"]) {
    if (lowCut["type"] === "switch" && !isNum(lowCut["hz"])) errors.push("a switch low cut needs hz");
    if (lowCut["type"] === "sweep" && (!isNum(lowCut["minHz"]) || !isNum(lowCut["maxHz"]))) errors.push("a sweepable low cut needs minHz and maxHz");
  }

  const eq = p["eq"];
  if (!isObj(eq) || !Array.isArray(eq["bands"]) || eq["bands"].length === 0 || eq["bands"].length > 8) {
    errors.push("eq.bands must list one to eight bands");
  } else {
    const seen = new Set<string>();
    eq["bands"].forEach((b: unknown, i: number) => {
      const path = `eq.bands[${i}]`;
      if (!isObj(b)) {
        errors.push(`${path} must be an object`);
        return;
      }
      if (!isStr(b["id"]) || !/^[a-z0-9]+$/.test(b["id"])) errors.push(`${path}.id must be lowercase letters and digits`);
      else if (seen.has(b["id"])) errors.push(`${path}.id repeats`);
      else seen.add(b["id"]);
      if (!isStr(b["name"])) errors.push(`${path}.name must be text`);
      if (b["shape"] !== "shelf-low" && b["shape"] !== "shelf-high" && b["shape"] !== "bell") errors.push(`${path}.shape is not known`);
      checkFrequency(b["frequency"], `${path}.frequency`, errors);
      const r = b["gainRangeDb"];
      if (!Array.isArray(r) || r.length !== 2 || !isNum(r[0]) || !isNum(r[1]) || r[0] >= r[1]) errors.push(`${path}.gainRangeDb must be [low, high]`);
      if (typeof b["hasQ"] !== "boolean") errors.push(`${path}.hasQ must be true or false`);
    });
  }

  const fader = p["fader"];
  if (!isObj(fader) || !isStr(fader["name"]) || !isNum(fader["minDb"]) || !isNum(fader["maxDb"]) || !isNum(fader["unityDb"])) errors.push("fader needs name, minDb, maxDb and unityDb");

  if (!Array.isArray(p["sends"])) errors.push("sends must be a list");
  else {
    p["sends"].forEach((s: unknown, i: number) => {
      if (!isObj(s) || !isStr(s["id"]) || !isStr(s["name"]) || !["aux", "bus", "fx"].includes(s["kind"] as string)) errors.push(`sends[${i}] needs id, name and kind`);
    });
  }

  if (!isObj(p["mains"]) || !isStr(p["mains"]["name"])) errors.push("mains.name must be text");

  const knobs = p["knobs"];
  if (!isObj(knobs) || (knobs["style"] !== "digital" && knobs["style"] !== "clock")) errors.push('knobs.style must be "digital" or "clock"');
  else {
    if (knobs["style"] === "clock" && (!isNum(knobs["spanDegrees"]) || knobs["spanDegrees"] <= 0 || knobs["spanDegrees"] > 360)) errors.push("clock knobs need spanDegrees up to 360");
    if (p["kind"] === "digital" && knobs["style"] === "clock") errors.push("a digital mixer cannot use clock knobs");
    if (p["kind"] === "analog" && knobs["style"] === "digital") errors.push("an analog mixer must use clock knobs");
  }

  const geq = p["graphicEq"];
  if (!isObj(geq) || typeof geq["onMixer"] !== "boolean" || !Number.isInteger(geq["bands"]) || typeof geq["where"] !== "string") errors.push("graphicEq needs onMixer, bands and where");

  if (!isNum(p["stepLimitDb"]) || p["stepLimitDb"] <= 0 || p["stepLimitDb"] > 6) errors.push("stepLimitDb must be above 0 and at most 6");

  return { ok: errors.length === 0, errors };
}

/** Parse and check; throws with every problem listed, so a bad profile fails loudly in tests and at start-up. */
export function parseProfile(value: unknown): MixerProfile {
  const result = validateProfile(value);
  if (!result.ok) throw new Error(`Bad mixer profile: ${result.errors.join("; ")}`);
  return value as MixerProfile;
}

export type { EqBand, SendBus };
