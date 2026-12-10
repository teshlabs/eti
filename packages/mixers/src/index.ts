export type { EqBand, FrequencySpec, MixerKind, MixerProfile, SendBus } from "./types";
export { parseProfile, validateProfile } from "./validate";
export type { ValidationResult } from "./validate";
export { PROFILES, brands, getProfile, profilesForBrand, resolveProfile } from "./profiles";
export { clockHour, clockLabel, degreesPerDb, eqKnobHour, eqKnobTurn, pickEqBand } from "./knob";
export type { EqChoice } from "./knob";
