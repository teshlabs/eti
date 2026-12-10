/**
 * A mixer profile says which controls a mixer family has. The advice engine speaks in
 * generic controls ("channel EQ, a mid band, cut 3 dB near 300 Hz"); the profile turns
 * that into a knob or a screen item the volunteer can actually find.
 * The matching JSON Schema is profile.schema.json at the package root.
 */

export type MixerKind = "analog" | "digital";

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

export interface SendBus {
  id: string;
  name: string;
  kind: "aux" | "bus" | "fx";
}

export interface MixerProfile {
  schemaVersion: 1;
  id: string;
  brand: string;
  model: string;
  /** Model names offered as suggestions on the Mixer screen. */
  models: string[];
  kind: MixerKind;
  /** One plain line shown under the model field. */
  summary: string;
  /** True only after someone has checked the controls against the real mixer. */
  verified: boolean;
  channels: { count: number };
  gain: { name: string; minDb: number; maxDb: number };
  lowCut: { available: boolean; type: "switch" | "sweep"; hz?: number; minHz?: number; maxHz?: number };
  eq: { bands: EqBand[] };
  fader: { name: string; minDb: number; maxDb: number; unityDb: number };
  sends: SendBus[];
  mains: { name: string };
  /** Analog knobs are described by clock position; digital desks by numbers on a screen. */
  knobs: { style: "digital" | "clock"; spanDegrees?: number };
  graphicEq: { onMixer: boolean; bands: number; where: string };
  /** Largest move the engine may advise in one step, in dB. */
  stepLimitDb: number;
  notes: string;
}
