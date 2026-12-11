import { INSTRUMENTS, MOMENTS } from "@eti/ml";
import { isKnownFlag, isKnownMetric, MAX_CHECK_WINDOW_SECONDS, METRICS } from "./metrics";
import { ACTIONS, CHANNEL_ROLES, CONTROLS, FAMILIES, RAISING_ACTIONS, type ActionId, type Combination, type Condition, type ControlId, type Problem } from "./types";

/**
 * Checks a problem file as written. Returns a list of plain errors, empty when it is valid, so a
 * reviewer sees every mistake at once. Runs in CI over every file in problems/.
 */

const ALLOWED_ACTIONS: Record<ControlId, readonly ActionId[]> = {
  "channel.eq": ["cut", "boost"],
  "channel.fader": ["up", "down"],
  "channel.gain": ["up", "down"],
  "channel.lowcut": ["turn_on"],
  "channel.mute": ["mute"],
  "channel.compressor": ["turn_on"],
  "channel.gate": ["turn_on"],
  "channel.monitor_send": ["up", "down"],
  "sub.level": ["up", "down"],
  "main.fader": ["up", "down"],
  "main.geq": ["cut", "boost"],
  "physical.mic_position": ["move_away", "move_closer"],
  "physical.mic_technique": ["ask", "check", "move_away"],
  "physical.cable": ["check"],
  "physical.speaker": ["check"],
  "physical.room": ["check", "ask"],
};

/** The biggest single move a fix may ask for. A mixer profile can lower it further. */
export const MAX_AMOUNT_DB = 12;

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isNumber = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const isText = (v: unknown): v is string => typeof v === "string" && v.trim() !== "";

export function validateCondition(c: unknown, path: string, errors: string[]): void {
  if (!isObject(c)) {
    errors.push(`${path}: a condition must be an object`);
    return;
  }
  const keys = Object.keys(c);
  const kind = keys.find((k) => ["all", "any", "not", "metric", "flag", "moment", "instrument", "persists_s"].includes(k));
  if (kind === undefined) {
    errors.push(`${path}: unknown condition ${JSON.stringify(c)}`);
    return;
  }
  const allowed = kind === "metric" ? ["metric", "gt", "gte", "lt", "lte"] : kind === "instrument" ? ["instrument", "present"] : [kind];
  for (const k of keys) if (!allowed.includes(k)) errors.push(`${path}: unexpected key "${k}" next to "${kind}"`);
  switch (kind) {
    case "all":
    case "any": {
      const list = c[kind];
      if (!Array.isArray(list) || list.length === 0) errors.push(`${path}.${kind}: needs a non-empty list`);
      else list.forEach((item, i) => validateCondition(item, `${path}.${kind}[${i}]`, errors));
      break;
    }
    case "not":
      validateCondition(c["not"], `${path}.not`, errors);
      break;
    case "metric": {
      if (!isText(c["metric"]) || !isKnownMetric(c["metric"])) errors.push(`${path}: unknown metric ${JSON.stringify(c["metric"])}`);
      const compares = ["gt", "gte", "lt", "lte"].filter((k) => k in c);
      if (compares.length === 0) errors.push(`${path}: a metric test needs gt, gte, lt or lte`);
      for (const k of compares) if (!isNumber(c[k])) errors.push(`${path}.${k}: must be a number`);
      break;
    }
    case "flag":
      if (!isText(c["flag"]) || !isKnownFlag(c["flag"])) errors.push(`${path}: unknown flag ${JSON.stringify(c["flag"])}`);
      break;
    case "moment": {
      const list = c["moment"];
      if (!Array.isArray(list) || list.length === 0 || !list.every((m) => (MOMENTS as readonly string[]).includes(m as string))) errors.push(`${path}.moment: needs a list of known moments`);
      break;
    }
    case "instrument":
      if (!(INSTRUMENTS as readonly string[]).includes(c["instrument"] as string)) errors.push(`${path}.instrument: unknown instrument`);
      if (typeof c["present"] !== "boolean") errors.push(`${path}.present: must be true or false`);
      break;
    case "persists_s":
      if (!isNumber(c["persists_s"]) || c["persists_s"] <= 0 || c["persists_s"] > 120) errors.push(`${path}.persists_s: seconds between 0 and 120`);
      break;
  }
}

export function validateProblem(raw: unknown): string[] {
  const errors: string[] = [];
  if (!isObject(raw)) return ["The file is not a mapping"];
  const p = raw;
  const where = isText(p["id"]) ? p["id"] : "?";
  const err = (msg: string): void => void errors.push(`${where}: ${msg}`);

  if (!isText(p["id"]) || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(p["id"])) err("id must be lowercase words joined by hyphens");
  if (!isText(p["name"])) err("name is required");
  if (!(FAMILIES as readonly string[]).includes(p["family"] as string)) err(`family must be one of ${FAMILIES.join(", ")}`);
  if (p["status"] !== "draft-needs-daniel-review" && p["status"] !== "reviewed") err("status must be draft-needs-daniel-review or reviewed");
  if (typeof p["measurable"] !== "boolean") err("measurable must be true or false");
  if (p["measurable"] === false && !isText(p["unmeasured_reason"])) err("a problem that cannot be measured needs unmeasured_reason");

  const detect = p["detect"];
  if (!isObject(detect)) err("detect is required");
  else {
    if (!Array.isArray(detect["all"]) || detect["all"].length === 0) err("detect.all needs at least one condition");
    else detect["all"].forEach((c, i) => validateCondition(c, `${where}: detect.all[${i}]`, errors));
    const cm = detect["confidence_min"];
    if (!isNumber(cm) || cm < 0.3 || cm > 1) err("detect.confidence_min must be between 0.3 and 1");
  }

  const severity = p["severity"];
  if (!isObject(severity)) err("severity is required");
  else {
    if (![1, 2, 3, 4].includes(severity["base"] as number)) err("severity.base must be 1, 2, 3 or 4");
    for (const key of ["raise_if", "lower_if"]) {
      const list = severity[key];
      if (list === undefined) continue;
      if (!Array.isArray(list)) err(`severity.${key} must be a list`);
      else list.forEach((c, i) => validateCondition(c, `${where}: severity.${key}[${i}]`, errors));
    }
  }

  const causeIds: string[] = [];
  const causes = p["causes"];
  if (!Array.isArray(causes) || causes.length === 0) err("causes needs at least one entry");
  else {
    causes.forEach((cause, i) => {
      if (!isObject(cause) || !isText(cause["id"]) || !isText(cause["label"])) {
        err(`causes[${i}] needs id and label`);
        return;
      }
      if (causeIds.includes(cause["id"])) err(`cause ${cause["id"]} appears twice`);
      causeIds.push(cause["id"]);
      const last = i === causes.length - 1;
      if (last && cause["when"] !== undefined) err("the last cause is the fallback and must have no when");
      if (!last && cause["when"] === undefined) err(`cause ${cause["id"]} needs a when, only the last cause is the fallback`);
      if (cause["when"] !== undefined) validateCondition(cause["when"], `${where}: causes[${i}].when`, errors);
    });
  }

  const fixes = p["fixes"];
  if (!isObject(fixes)) err("fixes is required");
  else {
    for (const id of Object.keys(fixes)) if (!causeIds.includes(id)) err(`fixes lists "${id}", which is not a cause`);
    for (const id of causeIds) {
      const list = fixes[id];
      if (!Array.isArray(list) || list.length === 0) {
        err(`cause ${id} has no fix`);
        continue;
      }
      list.forEach((fix, i) => validateFix(fix, `${where}: fixes.${id}[${i}]`, p["family"] === "feedback", errors));
    }
  }

  const avoid = p["avoid"];
  if (avoid !== undefined) {
    if (!Array.isArray(avoid)) err("avoid must be a list");
    else
      avoid.forEach((a, i) => {
        if (!isObject(a) || !isText(a["control"]) || !(ACTIONS as readonly string[]).includes(a["action"] as string)) err(`avoid[${i}] needs control and action`);
      });
  }

  const verify = p["verify"];
  if (!isObject(verify)) err("verify is required");
  else {
    if (!isText(verify["metric"]) || !isKnownMetric(verify["metric"])) err(`verify.metric ${JSON.stringify(verify["metric"])} is not a known metric`);
    if (isText(verify["metric"]) && isKnownMetric(verify["metric"])) {
      // A fix is judged once the meter has caught up. A metric nothing can drive has no such time, and a very slow one would pass the longest wait.
      const seconds = METRICS[verify["metric"]]?.integrationSeconds;
      if (seconds === null || seconds === undefined) err(`verify.metric ${verify["metric"]} has no measured integrationSeconds, so a fix cannot be checked with it; name a quicker stand-in and say why in verify.note`);
      else if (seconds + 1 > MAX_CHECK_WINDOW_SECONDS) err(`verify.metric ${verify["metric"]} takes ${seconds} s to settle, more than the ${MAX_CHECK_WINDOW_SECONDS - 1} s a check can wait`);
    }
    if (verify["expect"] !== "drop" && verify["expect"] !== "rise") err("verify.expect must be drop or rise");
    if (!isNumber(verify["by"]) || verify["by"] <= 0) err("verify.by must be a positive number");
    if (verify["note"] !== undefined && !isText(verify["note"])) err("verify.note must be text");
    // The wait is worked out from the metric (decide.ts), so a window written here would only disagree with it.
    if (verify["window_s"] !== undefined) err("verify.window_s is gone: the check window comes from the metric's integrationSeconds");
  }

  const words = p["words"];
  if (!isObject(words)) err("words is required");
  else {
    for (const key of ["symptom", "why", "means", "matters", "careful"]) if (!isText(words[key])) err(`words.${key} is required`);
    if (isText(words["symptom"]) && words["symptom"].length > 60) err("words.symptom is over 60 characters; it is one short line");
    if (isText(words["why"]) && words["why"].length > 140) err("words.why is over 140 characters; it is one sentence");
    for (const key of ["symptom", "why", "means", "matters", "careful"]) {
      const text = words[key];
      if (isText(text) && /[\u{1F300}-\u{1FAFF}☀-➿]/u.test(text)) err(`words.${key} has an emoji`);
    }
  }
  return errors;
}

function validateFix(fix: unknown, path: string, feedbackFamily: boolean, errors: string[]): void {
  if (!isObject(fix)) {
    errors.push(`${path}: a fix must be an object`);
    return;
  }
  const control = fix["control"] as ControlId;
  const action = fix["action"] as ActionId;
  if (!(CONTROLS as readonly string[]).includes(control)) {
    errors.push(`${path}: unknown control ${JSON.stringify(fix["control"])}`);
    return;
  }
  if (!ALLOWED_ACTIONS[control].includes(action)) errors.push(`${path}: ${control} cannot "${String(action)}"; it can ${ALLOWED_ACTIONS[control].join(" or ")}`);
  if (control.startsWith("channel.")) {
    if (!(CHANNEL_ROLES as readonly string[]).includes(fix["channel_of"] as string)) errors.push(`${path}: ${control} needs channel_of, one of the known roles`);
  } else if (fix["channel_of"] !== undefined) errors.push(`${path}: ${control} does not take channel_of`);
  const needsAmount = ["channel.eq", "channel.fader", "channel.gain", "channel.monitor_send", "sub.level", "main.fader", "main.geq"].includes(control);
  if (needsAmount) {
    if (!isNumber(fix["amount_db"]) || fix["amount_db"] <= 0 || fix["amount_db"] > MAX_AMOUNT_DB) errors.push(`${path}: amount_db must be above 0 and at most ${MAX_AMOUNT_DB}`);
  } else if (fix["amount_db"] !== undefined) errors.push(`${path}: ${control} takes no amount_db`);
  const needsFreq = control === "channel.eq" || control === "main.geq";
  if (needsFreq) {
    if (!isNumber(fix["freq_hz"]) || fix["freq_hz"] < 40 || fix["freq_hz"] > 16000) errors.push(`${path}: freq_hz must be between 40 and 16000`);
  } else if (fix["freq_hz"] !== undefined && control !== "channel.lowcut") errors.push(`${path}: ${control} takes no freq_hz`);
  if (control === "channel.lowcut" && fix["freq_hz"] !== undefined && !isNumber(fix["freq_hz"])) errors.push(`${path}: freq_hz must be a number`);
  if (fix["hint"] !== undefined && !isText(fix["hint"])) errors.push(`${path}: hint must be text`);
  // A mic that is ringing must never be told to get louder.
  if (feedbackFamily && (RAISING_ACTIONS as readonly string[]).includes(action)) errors.push(`${path}: a feedback problem must not raise anything`);
}

export function validateCombination(raw: unknown, problemIds: readonly string[]): string[] {
  const errors: string[] = [];
  if (!isObject(raw) || !isText(raw["id"])) return ["A combination needs an id"];
  const id = raw["id"];
  const known = (list: unknown, label: string): void => {
    if (!Array.isArray(list) || list.length === 0) errors.push(`${id}: ${label} needs a list`);
    else for (const item of list) if (!problemIds.includes(item as string)) errors.push(`${id}: ${label} names "${String(item)}", which is not a problem`);
  };
  if (!isText(raw["note"])) errors.push(`${id}: note is required`);
  switch (raw["kind"]) {
    case "suppress":
      if (raw["when_any_active"] !== undefined) {
        if (raw["when_active"] !== undefined) errors.push(`${id}: use when_active or when_any_active, not both`);
        known(raw["when_any_active"], "when_any_active");
      } else known(raw["when_active"], "when_active");
      known(raw["suppress"], "suppress");
      break;
    case "merge_cause":
      known(raw["problems"], "problems");
      if (!isText(raw["cause"])) errors.push(`${id}: cause is required`);
      break;
    case "no_raise_while":
      known(raw["while_any_active"], "while_any_active");
      break;
    case "no_raise_after_ring":
      known(raw["after_clears"], "after_clears");
      if (!isNumber(raw["for_s"]) || raw["for_s"] <= 0 || raw["for_s"] > 300) errors.push(`${id}: for_s must be between 1 and 300`);
      break;
    default:
      errors.push(`${id}: kind must be suppress, merge_cause, no_raise_while or no_raise_after_ring`);
  }
  return errors;
}

export type { Combination, Condition, Problem };
