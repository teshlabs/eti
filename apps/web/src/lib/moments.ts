import { MOMENTS, type Moment } from "@eti/ml";
import type { MomentLoudness } from "@eti/engine";
import { momentButtonLabel, momentWord, type VenueType } from "./venue";

/** The buttons, in the order a service usually runs. Their words follow the kind of place. */
const BUTTON_ORDER: readonly Moment[] = ["worship", "praise", "choir", "solo-keys", "prayer", "speaking", "offering", "silence-crowd"];

export function momentButtons(venue: VenueType = "church"): ReadonlyArray<{ id: Moment; label: string }> {
  return BUTTON_ORDER.map((id) => ({ id, label: momentButtonLabel(id, venue) }));
}

/** Kept for places that only need the ids and the church words. */
export const MOMENT_BUTTONS = momentButtons("church");

const SENTENCE: Record<Moment, string> = {
  speaking: "speaking",
  prayer: "prayer",
  praise: "praise",
  worship: "worship",
  choir: "the choir",
  "solo-keys": "a solo with keys",
  offering: "the offering",
  "silence-crowd": "a quiet moment",
};

export function momentSentence(moment: Moment, venue: VenueType = "church"): string {
  if (venue !== "church" && (moment === "worship" || moment === "praise")) return momentWord(moment, venue).toLowerCase();
  return SENTENCE[moment];
}

export function momentLabel(moment: Moment, venue: VenueType = "church"): string {
  return momentButtonLabel(moment, venue);
}

export function loudnessSentence(verdict: MomentLoudness, moment: Moment | null, venue: VenueType = "church"): string {
  const for_ = moment === null ? "" : ` for ${momentSentence(moment, venue)}`;
  if (verdict === "too-loud") return `Too loud${for_}`;
  if (verdict === "too-quiet") return `Too quiet${for_}`;
  return moment === null ? "Comfortable" : `Just right${for_}`;
}

// The buttons must offer every moment the tracker can report.
export const MOMENT_BUTTON_IDS: readonly Moment[] = MOMENT_BUTTONS.map((b) => b.id);
export const ALL_MOMENTS_COVERED: boolean = MOMENTS.every((m) => MOMENT_BUTTON_IDS.includes(m));
