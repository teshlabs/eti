export { createRng, gaussian } from "./random";
export { sine, pinkNoise, decayingImpulse, feedbackTone, rms } from "./signals";
export type {
  SignalSpec,
  SineSpec,
  PinkNoiseSpec,
  DecayingImpulseSpec,
  FeedbackToneSpec,
} from "./signals";
export { addInto, atLevel, bass, inRoom, keys, kick, voice } from "./instruments";
export type { KeysPatch, Take } from "./instruments";
