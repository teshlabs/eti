/**
 * A mixer profile says which controls a mixer family has. The advice engine speaks in
 * generic controls ("channel EQ, a mid band, cut 3 dB near 300 Hz"); the profile turns
 * that into a knob or a screen item the volunteer can actually find.
 * The matching JSON Schema is profile.schema.json at the package root.
 */

export type MixerKind = "analog" | "digital";

export type MixerGroup = "analog" | "behringer-midas" | "allen-heath" | "yamaha" | "others";

export type MainEqType = "none" | "geq" | "peq" | "geq-or-peq";

export type FrequencySpec = { mode: "fixed"; hz: number } | { mode: "sweep"; minHz: number; maxHz: number };

export interface EqBand {
  id: string;
  /** The name printed on the mixer: LOW, MID, Hi mid. */
  name: string;
  shape: "shelf-low" | "shelf-high" | "bell";
  frequency: FrequencySpec;
  /** Lowest and highest gain in dB. */
  gainRangeDb: [number, number];
  hasQ: boolean;
}

/**
 * One kind of channel strip. Analog desks have different EQ on mono and stereo channels, so
 * the bands a channel has depend on its number. `channels` is the inclusive range of channel
 * numbers, or "any" when every channel has the same strip.
 */
export interface EqStrip {
  id: string;
  name: string;
  channels: [number, number] | "any";
  bands: EqBand[];
}

export interface SendBus {
  id: string;
  name: string;
  kind: "aux" | "bus" | "fx";
}

export interface MixerProfile {
  schemaVersion: 3;
  id: string;
  brand: string;
  model: string;
  /** Model names offered as suggestions on the Mixer screen. */
  models: string[];
  /** The family name shown on the Mixer screen, one family per profile. */
  family: string;
  /** The row the family is listed under on the Mixer screen. */
  group: MixerGroup;
  kind: MixerKind;
  /** The control app for a digital desk, in the words a volunteer would say. */
  app?: string;
  /** One plain line shown under the model field. */
  summary: string;
  /** True only after someone has checked the controls against the real mixer. */
  verified: boolean;
  channels: { count: number };
  gain: { name: string; minDb: number; maxDb: number };
  lowCut: { available: boolean; type: "switch" | "sweep"; hz?: number; minHz?: number; maxHz?: number };
  /** The words printed on this desk, so a sentence can use them. */
  vocabulary: { mainOutput: string; lowCut: string; gain: string; aux: string };
  /** The EQ for a channel whose strip is not known. For an analog desk without `strips`, only bands every strip is known to have are used. */
  channelEq: { bands: EqBand[] };
  /** EQ per strip, picked by channel number. Absent when the model's layout of mono and stereo channels is not known. */
  strips?: EqStrip[];
  /** True when the sweep ranges are a stand-in, not read from a source. The reach rule then caps fixability at 0.6. */
  rangesUnsourced?: boolean;
  /** Wherever the desk offers one-knob shortcuts, as on the Yamaha TF, DM3 and MG. */
  oneKnob?: { eq?: { name: string; options: string[] }; comp?: { name: string } };
  /**
   * Help the desk gives for setting the gain. "auto" means it sets the gain itself (Behringer
   * EZ-Gain); "meter" means a meter shows when the level is right (Yamaha GainFinder shows green).
   */
  gainAssist?: { name: string; mode: "auto" | "meter"; target?: string };
  fader: { name: string; minDb: number; maxDb: number; unityDb: number };
  sends: SendBus[];
  mains: { name: string };
  /** Analog knobs are described by clock position; digital desks by numbers on a screen. */
  knobs: { style: "digital" | "clock"; spanDegrees?: number };
  /** What the desk can do about the room on the main outputs. */
  mainEq: { type: MainEqType; bands: number; where: string; feedbackAssistant: boolean };
  /** Where the figures came from. Empty when the profile is a stand-in. */
  specSource: string[];
  /** Figures still to confirm against the real mixer. Shown in the PR, never hidden. */
  todo: string[];
  /** Largest move the engine may advise in one step, in dB. */
  stepLimitDb: number;
  notes: string;
}
