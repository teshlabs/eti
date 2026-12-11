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

function checkBands(bands: unknown, path0: string, errors: string[]): boolean {
  if (!Array.isArray(bands) || bands.length === 0 || bands.length > 8) {
    errors.push(`${path0} must list one to eight bands`);
    return false;
  }
  const seen = new Set<string>();
  bands.forEach((b: unknown, i: number) => {
    const path = `${path0}[${i}]`;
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
  return true;
}

export function validateProfile(value: unknown): ValidationResult {
  const errors: string[] = [];
  if (!isObj(value)) return { ok: false, errors: ["profile must be an object"] };
  const p = value;

  if (p["schemaVersion"] !== 3) errors.push("schemaVersion must be 3");
  if (!isStr(p["id"]) || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(p["id"])) errors.push("id must be lowercase words joined by hyphens");
  for (const key of ["brand", "model", "family", "summary", "notes"] as const) {
    if (typeof p[key] !== "string" || (key !== "notes" && (p[key] as string).length === 0)) errors.push(`${key} must be text`);
  }
  if (!Array.isArray(p["models"]) || p["models"].length === 0 || !p["models"].every(isStr)) errors.push("models must be a list of names");
  if (!["analog", "behringer-midas", "allen-heath", "yamaha", "others"].includes(p["group"] as string)) errors.push("group is not known");
  if (p["app"] !== undefined && !isStr(p["app"])) errors.push("app must be text");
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

  const vocab = p["vocabulary"];
  if (!isObj(vocab) || !["mainOutput", "lowCut", "gain", "aux"].every((k) => isStr(vocab[k]))) errors.push("vocabulary needs mainOutput, lowCut, gain and aux");

  const one = p["oneKnob"];
  if (one !== undefined) {
    const eqOk = (e: unknown): boolean => e === undefined || (isObj(e) && isStr(e["name"]) && Array.isArray(e["options"]) && e["options"].every(isStr));
    const compOk = (c: unknown): boolean => c === undefined || (isObj(c) && isStr(c["name"]));
    if (!isObj(one) || !eqOk(one["eq"]) || !compOk(one["comp"])) errors.push("oneKnob needs eq {name, options} and/or comp {name}");
  }

  const assist = p["gainAssist"];
  if (assist !== undefined && (!isObj(assist) || !isStr(assist["name"]) || (assist["mode"] !== "auto" && assist["mode"] !== "meter") || (assist["target"] !== undefined && !isStr(assist["target"])))) {
    errors.push("gainAssist needs a name and a mode of auto or meter");
  }

  const eq = p["channelEq"];
  if (!isObj(eq)) errors.push("channelEq.bands must list one to eight bands");
  else checkBands(eq["bands"], "channelEq.bands", errors);

  const strips = p["strips"];
  if (strips !== undefined) {
    if (!Array.isArray(strips) || strips.length === 0 || strips.length > 8) errors.push("strips must list one to eight strips");
    else {
      const seenStrips = new Set<string>();
      strips.forEach((st: unknown, i: number) => {
        const path = `strips[${i}]`;
        if (!isObj(st)) {
          errors.push(`${path} must be an object`);
          return;
        }
        if (!isStr(st["id"]) || !/^[a-z0-9]+$/.test(st["id"])) errors.push(`${path}.id must be lowercase letters and digits`);
        else if (seenStrips.has(st["id"])) errors.push(`${path}.id repeats`);
        else seenStrips.add(st["id"]);
        if (!isStr(st["name"])) errors.push(`${path}.name must be text`);
        const ch = st["channels"];
        const rangeOk = Array.isArray(ch) && ch.length === 2 && Number.isInteger(ch[0]) && Number.isInteger(ch[1]) && (ch[0] as number) >= 1 && (ch[0] as number) <= (ch[1] as number);
        if (ch !== "any" && !rangeOk) errors.push(`${path}.channels must be "any" or [from, to]`);
        checkBands(st["bands"], `${path}.bands`, errors);
      });
    }
  }
  if (p["rangesUnsourced"] !== undefined && typeof p["rangesUnsourced"] !== "boolean") errors.push("rangesUnsourced must be true or false");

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

  const meq = p["mainEq"];
  if (
    !isObj(meq) ||
    !["none", "geq", "peq", "geq-or-peq"].includes(meq["type"] as string) ||
    !Number.isInteger(meq["bands"]) ||
    typeof meq["where"] !== "string" ||
    typeof meq["feedbackAssistant"] !== "boolean"
  ) {
    errors.push("mainEq needs type, bands, where and feedbackAssistant");
  }

  for (const key of ["specSource", "todo"] as const) {
    if (!Array.isArray(p[key]) || !(p[key] as unknown[]).every((s) => typeof s === "string" && s.length > 0)) errors.push(`${key} must be a list of text`);
  }
  // A profile that guesses nothing but leaves a figure open must say so; one with a todo cannot claim to be checked.
  if (p["verified"] === true && Array.isArray(p["todo"]) && p["todo"].length > 0) errors.push("a verified profile cannot have open todo items");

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
