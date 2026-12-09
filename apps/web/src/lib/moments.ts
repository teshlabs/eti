import { MOMENTS, type Moment } from "@eti/ml";
import type { MomentLoudness } from "@eti/engine";

/** Short names for the buttons, in the order a service usually runs. */
export const MOMENT_BUTTONS: ReadonlyArray<{ id: Moment; label: string }> = [
  { id: "worship", label: "Worship" },
  { id: "praise", label: "Praise" },
  { id: "choir", label: "Choir" },
  { id: "solo-keys", label: "Keys solo" },
  { id: "prayer", label: "Prayer" },
  { id: "sermon", label: "Sermon" },
  { id: "offering", label: "Offering" },
  { id: "announcements", label: "Notices" },
  { id: "silence-crowd", label: "Quiet" },
];

export const MOMENT_SENTENCE: Record<Moment, string> = {
  sermon: "a sermon",
  prayer: "prayer",
  praise: "praise",
  worship: "worship",
  choir: "the choir",
  "solo-keys": "a solo with keys",
  offering: "the offering",
  announcements: "the notices",
  "silence-crowd": "a quiet moment",
};

export function momentLabel(moment: Moment): string {
  return MOMENT_BUTTONS.find((b) => b.id === moment)?.label ?? moment;
}

export function loudnessSentence(verdict: MomentLoudness, moment: Moment | null): string {
  const for_ = moment === null ? "" : ` for ${MOMENT_SENTENCE[moment]}`;
  if (verdict === "too-loud") return `Too loud${for_}`;
  if (verdict === "too-quiet") return `Too quiet${for_}`;
  return moment === null ? "Comfortable" : `Just right${for_}`;
}

// The buttons must offer every moment the tracker can report.
export const MOMENT_BUTTON_IDS: readonly Moment[] = MOMENT_BUTTONS.map((b) => b.id);
export const ALL_MOMENTS_COVERED: boolean = MOMENTS.every((m) => MOMENT_BUTTON_IDS.includes(m));
