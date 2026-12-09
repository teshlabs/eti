import xr18 from "../profiles/behringer-xr18.json";
import xenyx from "../profiles/behringer-xenyx.json";
import yamahaMg from "../profiles/yamaha-mg.json";
import mackie from "../profiles/mackie-profx.json";
import soundcraft from "../profiles/soundcraft-efx.json";
import zed from "../profiles/allen-heath-zed.json";
import genericAnalog from "../profiles/generic-analog.json";
import genericDigital from "../profiles/generic-digital.json";
import type { MixerProfile } from "./types";
import { parseProfile } from "./validate";

/** Every shipped profile, checked when the package loads so a bad file can never reach a volunteer. */
export const PROFILES: readonly MixerProfile[] = [xr18, xenyx, yamahaMg, mackie, soundcraft, zed, genericAnalog, genericDigital].map(parseProfile);

export function getProfile(id: string): MixerProfile | undefined {
  return PROFILES.find((p) => p.id === id);
}

/** Brands in the order the Mixer screen shows them, with the "Not sure" choice last. */
export function brands(): string[] {
  const named = [...new Set(PROFILES.map((p) => p.brand).filter((b) => b !== "Not sure"))];
  return [...named, "Not sure"];
}

export function profilesForBrand(brand: string): MixerProfile[] {
  return PROFILES.filter((p) => p.brand === brand);
}

/**
 * The profile to use for a brand and typed model name. A brand with one family goes
 * straight to it; "Not sure" (or no match) falls back to a generic desk of the right kind.
 */
export function resolveProfile(brand: string, modelText: string, fallbackKind: "analog" | "digital" = "analog"): MixerProfile {
  // The generic profiles share the brand "Not sure"; they are chosen by kind, never by name.
  const inBrand = brand === "Not sure" ? [] : profilesForBrand(brand);
  const text = modelText.trim().toLowerCase();
  if (inBrand.length > 0) {
    const byModel = inBrand.find((p) => p.models.some((m) => text !== "" && (text.includes(m.toLowerCase()) || m.toLowerCase().includes(text))));
    if (byModel) return byModel;
    // A brand can hold an analog and a digital family; with no model typed, the first is the most common.
    const first = inBrand[0];
    if (first) return first;
  }
  const generic = getProfile(fallbackKind === "digital" ? "generic-digital" : "generic-analog");
  if (!generic) throw new Error("Generic profiles are always shipped");
  return generic;
}
