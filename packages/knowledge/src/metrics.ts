/**
 * Every measured value a problem may test. The engine builds a value for each from the meters,
 * the recogniser and the soundcheck (packages/engine/src/situation.ts). A problem naming a metric
 * not listed here fails validation, so a typo can never silently disable a rule.
 */

export interface MetricInfo {
  unit: string;
  means: string;
}

export const METRICS: Readonly<Record<string, MetricInfo>> = {
  "level.spl_a": { unit: "dB(A)", means: "Room level. Missing until the phone is calibrated." },
  "level.over_moment_db": { unit: "dB", means: "How far the level is above the loudest right for this moment. Negative is inside the range." },
  "level.under_moment_db": { unit: "dB", means: "How far the level is below the quietest right for this moment. Negative is inside the range." },
  "level.dose_fraction": { unit: "fraction", means: "Share of the daily hearing limit used so far. 1 is the whole limit." },
  "level.swing_db": { unit: "dB", means: "Spread between the loud and quiet parts of the last 20 seconds of speech." },
  "level.peak_jump_db": { unit: "dB", means: "How far the loudest second in the last 20 seconds stands above the typical one." },
  "level.pumping_db": { unit: "dB", means: "Size of steady up and down breathing in the level while the music plays." },
  "zone.boom.dev_db": { unit: "dB", means: "Boom zone (50 to 160 Hz) against its target. Positive is too much." },
  "zone.warmth.dev_db": { unit: "dB", means: "Warmth zone (160 to 400 Hz) against its target. Positive is too much." },
  "zone.body.dev_db": { unit: "dB", means: "Body zone (400 Hz to 1 kHz) against its target. Positive is too much." },
  "zone.clarity.dev_db": { unit: "dB", means: "Clarity zone (1 to 5 kHz) against its target. Positive is too much." },
  "zone.air.dev_db": { unit: "dB", means: "Air zone (5 kHz and up) against its target. Positive is too much." },
  "tone.nasal_db": { unit: "dB", means: "Energy near 1 kHz against the bands either side. A honk in a voice." },
  "feedback.risk": { unit: "0 to 1", means: "How close a tone is to ringing. 1 is ringing." },
  "feedback.freq_hz": { unit: "Hz", means: "Pitch of the tone that is ringing or building." },
  "feedback.tail_s": { unit: "seconds", means: "How long a tone keeps ringing after the music stops." },
  "lowend.kick_punch_db": { unit: "dB", means: "How far the kick stands above the steady bass." },
  "lowend.kick_count": { unit: "count", means: "Kick-like hits heard in the last 30 seconds." },
  "lowend.sustained_over_punch_db": { unit: "dB", means: "How far steady bass is above the kick's peaks. Positive means bass is burying the kick." },
  "lowend.rumble_db": { unit: "dB", means: "Energy below 40 Hz against the level of the bass. Stage rumble or handling." },
  "lowend.thump_count": { unit: "count", means: "Low thumps in the last 30 seconds with no drum kit heard. Pops, breath or handling on a mic." },
  "sibilance.ratio_db": { unit: "dB", means: "Hiss of the letter S against the voice. Positive is harsher." },
  "speech.modulation": { unit: "0 to 1", means: "How clearly the speech rhythm comes through. Low means the words are smeared." },
  "speech.clarity_gap_db": { unit: "dB", means: "How far the clarity zone sits below where it should for speech." },
  "noise.hum_db": { unit: "dB", means: "A steady tone at 50 or 100 Hz standing above its neighbours. Mains hum." },
  "noise.hiss_db": { unit: "dB", means: "High-frequency noise level when nothing is playing, against its target." },
  "noise.floor_db": { unit: "dB", means: "How loud the quiet moments are, against a good room." },
  "room.rt60_s": { unit: "seconds", means: "Echo time of the room, from the soundcheck. Missing if no soundcheck was done." },
  "room.bass_build_up_db": { unit: "dB", means: "How much the room boosts one bass pitch, from the soundcheck." },
  "room.ring_risk_hz": { unit: "Hz", means: "The pitch where the soundcheck found the room most likely to ring." },
  "balance.dominance_db": { unit: "dB", means: "How far the most prominent instrument stands above the rest of the band, as far as it can be told apart." },
  "balance.confidence": { unit: "0 to 1", means: "How far the hearing-balance estimate can be trusted. Missing until the band has been taught in the line check." },
  "balance.backing_off_db": { unit: "dB", means: "How far backing voices sit outside the range allowed for this moment, against the main voice. Positive is too loud, negative is lost. 0 is inside the range." },
  "balance.choir_off_db": { unit: "dB", means: "How far the choir sit outside the range allowed for this moment, against the main voice. Positive is too loud, negative is lost. 0 is inside the range." },
  "balance.keys_off_db": { unit: "dB", means: "How far the keys sit outside the range allowed for this moment, against the main voice. Positive is too loud, negative is lost. 0 is inside the range." },
  "balance.organ_off_db": { unit: "dB", means: "How far the organ sit outside the range allowed for this moment, against the main voice. Positive is too loud, negative is lost. 0 is inside the range." },
  "balance.kit_off_db": { unit: "dB", means: "How far the drums sit outside the range allowed for this moment, against the main voice. Positive is too loud, negative is lost. 0 is inside the range." },
  "balance.bass_off_db": { unit: "dB", means: "How far the bass sit outside the range allowed for this moment, against the main voice. Positive is too loud, negative is lost. 0 is inside the range." },
  "balance.guitar_off_db": { unit: "dB", means: "How far the guitar sit outside the range allowed for this moment, against the main voice. Positive is too loud, negative is lost. 0 is inside the range." },
  "balance.violin_off_db": { unit: "dB", means: "How far the violin sit outside the range allowed for this moment, against the main voice. Positive is too loud, negative is lost. 0 is inside the range." },
  "balance.horns_off_db": { unit: "dB", means: "How far the horns sit outside the range allowed for this moment, against the main voice. Positive is too loud, negative is lost. 0 is inside the range." },
  "balance.perc_off_db": { unit: "dB", means: "How far the percussion sit outside the range allowed for this moment, against the main voice. Positive is too loud, negative is lost. 0 is inside the range." },
  "balance.talking_off_db": { unit: "dB", means: "How far the talking drum sit outside the range allowed for this moment, against the main voice. Positive is too loud, negative is lost. 0 is inside the range." },
  "band.vocal_cover_db": { unit: "dB", means: "How much keys or guitars fill the same range as the voice. Positive means the voice is covered." },
  "guard.confidence": { unit: "0 to 1", means: "How far the listening can be trusted right now." },
};

/** Yes or no values a problem may test with `flag`. */
export const FLAGS: Readonly<Record<string, string>> = {
  "feedback.ringing": "A tone is ringing right now.",
  "feedback.building": "A tone is growing and may ring soon.",
  "level.clipping": "The microphone or the mix is distorting.",
  "level.too_loud_for_moment": "Louder than the range for this moment.",
  "level.too_quiet_for_moment": "Quieter than the range for this moment.",
  "ears.high": "Hearing dose is high for the time so far.",
  "mixer.analog": "The mixer is analog.",
  "mixer.digital": "The mixer is digital.",
  "gear.geq": "A graphic EQ is on the main speakers.",
};

export function isKnownMetric(name: string): boolean {
  return Object.hasOwn(METRICS, name);
}
export function isKnownFlag(name: string): boolean {
  return Object.hasOwn(FLAGS, name);
}
