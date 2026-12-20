import type { MlpHead } from "./head-mlp";
import type { LiveCalibration } from "./live-fusion";

/**
 * Entries the trained head stops deciding, and the YAMNet class score from which the rules claim each
 * instead, chosen on real songs heard through a simulated church (training/scripts/ear_classes.py).
 *
 * The round 3 head was trained on Etí Church Bench, which is rendered, and on real rooms it almost never
 * reached its own bar for some entries: it needed 97% to name the keyboard, so a keyboard playing pads
 * was never named (Daniel, 20 Dec 2026). YAMNet's own classes were trained on two million real
 * recordings, and on real music through the church path they name those entries at the measured
 * precision. The file is data only, so a change reaches phones by the web update.
 */
export interface RealRules {
  /** Where the thresholds came from, for the record. */
  source: string;
  /** Entry id to the class score from which the rules claim it. */
  entries: Record<string, number>;
}

export function parseRealRules(value: unknown): RealRules | null {
  if (!value || typeof value !== "object") return null;
  const v = value as { source?: unknown; entries?: unknown };
  if (typeof v.source !== "string" || !v.entries || typeof v.entries !== "object") return null;
  const entries: Record<string, number> = {};
  for (const [id, at] of Object.entries(v.entries as Record<string, unknown>)) {
    // A bar outside (0, 1) is not a class score; a broken file must not switch an entry off or on for good.
    if (typeof at === "number" && at > 0 && at < 1) entries[id] = at;
  }
  return { source: v.source, entries };
}

/** The calibration and head with the listed entries handed to the rules at the measured bars. Neither input changes. */
export function withRealRules(calibration: LiveCalibration, head: MlpHead | undefined, rules: RealRules): { calibration: LiveCalibration; head: MlpHead | undefined } {
  const entries = { ...calibration.entries };
  for (const [id, presentAt] of Object.entries(rules.entries)) entries[id] = { ...entries[id], presentAt };
  const next = { ...calibration, entries };
  if (!head) return { calibration: next, head };
  const rulesFor = [...new Set([...(head.meta.rulesFor ?? []), ...Object.keys(rules.entries)])].sort();
  return { calibration: next, head: { ...head, meta: { ...head.meta, rulesFor } } };
}
