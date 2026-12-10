import type { Moment } from "@eti/ml";

/**
 * A setup has a type: Church, Event hall or Studio. For now the type only changes words, and so
 * does the word for the main speakers (Daniel's church says "house").
 */

export const VENUES = ["church", "hall", "studio"] as const;
export type VenueType = (typeof VENUES)[number];

export const VENUE_LABEL: Record<VenueType, string> = { church: "Church", hall: "Event hall", studio: "Studio" };

export const MAIN_WORDS = ["Main", "House", "FOH", "PA"] as const;
export type MainWord = (typeof MAIN_WORDS)[number];

/** What the people in the room are called. */
export function audienceWord(venue: VenueType): string {
  return venue === "church" ? "the congregation" : venue === "hall" ? "the audience" : "the room";
}

/** Worship and Praise become Slow songs and Upbeat songs outside a church. Speaking stays Speaking. */
export function momentWord(moment: Moment, venue: VenueType): string {
  if (venue !== "church") {
    if (moment === "worship") return "Slow songs";
    if (moment === "praise") return "Upbeat songs";
  }
  return MOMENT_LABELS[moment];
}

const MOMENT_LABELS: Record<Moment, string> = {
  speaking: "Speaking",
  prayer: "Prayer",
  praise: "Praise",
  worship: "Worship",
  choir: "Choir",
  "solo-keys": "Solo with keys",
  offering: "Offering",
  "silence-crowd": "Quiet or crowd",
};

/** The short name for the moment buttons, in the order a service usually runs. */
export function momentButtonLabel(moment: Moment, venue: VenueType): string {
  if (moment === "solo-keys") return "Keys solo";
  if (moment === "silence-crowd") return "Quiet";
  return momentWord(moment, venue);
}

/** "the main speakers", "the house speakers": the one phrase every sentence uses. */
export function mainSpeakersPhrase(word: MainWord): string {
  return word === "Main" ? "the main speakers" : `the ${word} speakers`;
}

export function isVenue(value: unknown): value is VenueType {
  return typeof value === "string" && (VENUES as readonly string[]).includes(value);
}
export function isMainWord(value: unknown): value is MainWord {
  return typeof value === "string" && (MAIN_WORDS as readonly string[]).includes(value);
}
