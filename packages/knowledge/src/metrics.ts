/**
 * Every measured value a problem may test. The engine builds a value for each from the meters,
 * the recogniser and the soundcheck (packages/engine/src/situation.ts). A problem naming a metric
 * not listed here fails validation, so a typo can never silently disable a rule.
 */

export interface MetricInfo {
  unit: string;
  means: string;
  /**
   * Seconds this value takes to settle after the sound changes once, measured by
   * packages/engine/src/metric-step.test.ts. Null when nothing the harness can play drives it, so no
   * problem may check a fix with it.
   */
  integrationSeconds: number | null;
}

export const METRICS: Readonly<Record<string, MetricInfo>> = {
  "level.dbfs": { unit: "dBFS", means: "Overall A-weighted level before calibration. Needs no phone calibration.", integrationSeconds: 2 },
  "level.spl_a": { unit: "dB(A)", means: "Room level. Missing until the phone is calibrated.", integrationSeconds: 2 },
  "level.over_moment_db": { unit: "dB", means: "How far the level is above the loudest right for this moment. Negative is inside the range.", integrationSeconds: 2 },
  "level.under_moment_db": { unit: "dB", means: "How far the level is below the quietest right for this moment. Negative is inside the range.", integrationSeconds: 2 },
  "level.dose_fraction": { unit: "fraction", means: "Share of the daily hearing limit used so far. 1 is the whole limit.", integrationSeconds: null },
  "level.swing_db": { unit: "dB", means: "Spread between the loud and quiet parts of the last 20 seconds of speech.", integrationSeconds: 17 },
  "level.peak_jump_db": { unit: "dB", means: "How far the loudest second in the last 20 seconds stands above the typical one.", integrationSeconds: 20 },
  "level.pumping_db": { unit: "dB", means: "Size of steady up and down breathing in the level while the music plays.", integrationSeconds: null },
  "zone.boom.dev_db": { unit: "dB", means: "Boom zone (50 to 160 Hz) against its target. Positive is too much.", integrationSeconds: 4 },
  "zone.warmth.dev_db": { unit: "dB", means: "Warmth zone (160 to 400 Hz) against its target. Positive is too much.", integrationSeconds: 4 },
  "zone.body.dev_db": { unit: "dB", means: "Body zone (400 Hz to 1 kHz) against its target. Positive is too much.", integrationSeconds: 4 },
  "zone.clarity.dev_db": { unit: "dB", means: "Clarity zone (1 to 5 kHz) against its target. Positive is too much.", integrationSeconds: 4 },
  "zone.air.dev_db": { unit: "dB", means: "Air zone (5 kHz and up) against its target. Positive is too much.", integrationSeconds: 5 },
  "tone.nasal_db": { unit: "dB", means: "Energy near 1 kHz against the bands either side. A honk in a voice.", integrationSeconds: 3 },
  "feedback.risk": { unit: "0 to 1", means: "How close a tone is to ringing. 1 is ringing.", integrationSeconds: 1 },
  "feedback.freq_hz": { unit: "Hz", means: "Pitch of the tone that is ringing or building.", integrationSeconds: null },
  "feedback.tail_s": { unit: "seconds", means: "How long a tone keeps ringing after the music stops.", integrationSeconds: 1 },
  "lowend.kick_punch_db": { unit: "dB", means: "How far the kick stands above the steady bass.", integrationSeconds: 3 },
  "lowend.kick_count": { unit: "count", means: "Kick-like hits heard in the last 30 seconds.", integrationSeconds: 27 },
  "lowend.sustained_over_punch_db": { unit: "dB", means: "How far steady bass is above the kick's peaks. Positive means bass is burying the kick.", integrationSeconds: 3 },
  "lowend.rumble_db": { unit: "dB", means: "Energy below 40 Hz against the level of the bass. Stage rumble or handling.", integrationSeconds: null },
  "lowend.thump_count": { unit: "count", means: "Low thumps in the last 30 seconds with no drum kit heard. Pops, breath or handling on a mic.", integrationSeconds: 27 },
  "sibilance.ratio_db": { unit: "dB", means: "Hiss of the letter S against the voice. Positive is harsher.", integrationSeconds: 2 },
  "speech.modulation": { unit: "0 to 1", means: "How clearly the speech rhythm comes through. Low means the words are smeared.", integrationSeconds: null },
  "speech.clarity_gap_db": { unit: "dB", means: "How far the clarity zone sits below where it should for speech.", integrationSeconds: 4 },
  "noise.hum_db": { unit: "dB", means: "A steady tone at 50 or 100 Hz standing above its neighbours. Mains hum.", integrationSeconds: 6 },
  "noise.hiss_db": { unit: "dB", means: "High-frequency noise level when nothing is playing, against its target.", integrationSeconds: 5 },
  "noise.floor_db": { unit: "dB", means: "How loud the quiet moments are, against a good room.", integrationSeconds: null },
  "room.rt60_s": { unit: "seconds", means: "Echo time of the room, from the soundcheck. Missing if no soundcheck was done.", integrationSeconds: null },
  "room.bass_build_up_db": { unit: "dB", means: "How much the room boosts one bass pitch, from the soundcheck.", integrationSeconds: null },
  "room.ring_risk_hz": { unit: "Hz", means: "The pitch where the soundcheck found the room most likely to ring.", integrationSeconds: null },
  "balance.dominance_db": { unit: "dB", means: "How far the most prominent instrument stands above the rest of the band, as far as it can be told apart.", integrationSeconds: 6 },
  "balance.confidence": { unit: "0 to 1", means: "How far the hearing-balance estimate can be trusted. Missing until the band has been taught in the line check.", integrationSeconds: null },
  "balance.backing_off_db": { unit: "dB", means: "How far backing voices sit outside the range allowed for this moment, against the main voice. Positive is too loud, negative is lost. 0 is inside the range.", integrationSeconds: 6 },
  "balance.choir_off_db": { unit: "dB", means: "How far the choir sit outside the range allowed for this moment, against the main voice. Positive is too loud, negative is lost. 0 is inside the range.", integrationSeconds: 6 },
  "balance.keys_off_db": { unit: "dB", means: "How far the keys sit outside the range allowed for this moment, against the main voice. Positive is too loud, negative is lost. 0 is inside the range.", integrationSeconds: 6 },
  "balance.organ_off_db": { unit: "dB", means: "How far the organ sit outside the range allowed for this moment, against the main voice. Positive is too loud, negative is lost. 0 is inside the range.", integrationSeconds: 6 },
  "balance.kit_off_db": { unit: "dB", means: "How far the drums sit outside the range allowed for this moment, against the main voice. Positive is too loud, negative is lost. 0 is inside the range.", integrationSeconds: 6 },
  "balance.bass_off_db": { unit: "dB", means: "How far the bass sit outside the range allowed for this moment, against the main voice. Positive is too loud, negative is lost. 0 is inside the range.", integrationSeconds: 6 },
  "balance.guitar_off_db": { unit: "dB", means: "How far the guitar sit outside the range allowed for this moment, against the main voice. Positive is too loud, negative is lost. 0 is inside the range.", integrationSeconds: 6 },
  "balance.violin_off_db": { unit: "dB", means: "How far the violin sit outside the range allowed for this moment, against the main voice. Positive is too loud, negative is lost. 0 is inside the range.", integrationSeconds: 6 },
  "balance.horns_off_db": { unit: "dB", means: "How far the horns sit outside the range allowed for this moment, against the main voice. Positive is too loud, negative is lost. 0 is inside the range.", integrationSeconds: 6 },
  "balance.perc_off_db": { unit: "dB", means: "How far the percussion sit outside the range allowed for this moment, against the main voice. Positive is too loud, negative is lost. 0 is inside the range.", integrationSeconds: 6 },
  "balance.talking_off_db": { unit: "dB", means: "How far the talking drum sit outside the range allowed for this moment, against the main voice. Positive is too loud, negative is lost. 0 is inside the range.", integrationSeconds: 6 },
  "band.vocal_cover_db": { unit: "dB", means: "How much keys or guitars fill the same range as the voice. Positive means the voice is covered.", integrationSeconds: 4 },
  "band.voice_buried_db": { unit: "dB", means: "How far past the buried line the level reader puts the singer under the loudest other part, while a voice is heard. Positive means the singer is buried.", integrationSeconds: 10 },
  "band.part_over_db": { unit: "dB", means: "How far past the too-loud line the level reader puts one part against the singer. Positive means that part is over the singer.", integrationSeconds: 10 },
  "tone.part_warmth": { unit: "share", means: "How far past the line one part's share of the warmth zone is, while the level reader can tell. Positive means one part carries it.", integrationSeconds: 10 },
  "tone.part_body": { unit: "share", means: "How far past the line one part's share of the body zone is. Positive means one part carries it.", integrationSeconds: 10 },
  "tone.part_clarity": { unit: "share", means: "How far past the line one part's share of the clarity zone is. Positive means one part carries it.", integrationSeconds: 10 },
  "guard.confidence": { unit: "0 to 1", means: "How far the listening can be trusted right now.", integrationSeconds: null },
};

/** Yes or no values a problem may test with `flag`. */
export const FLAGS: Readonly<Record<string, string>> = {
  "feedback.ringing": "A tone is ringing right now.",
  "feedback.building": "A tone is growing and may ring soon.",
  "level.clipping": "The microphone or the mix is distorting.",
  "level.too_loud_for_moment": "Louder than the range for this moment.",
  "level.too_quiet_for_moment": "Quieter than the range for this moment.",
  "level.stage_dominant": "The stage check in rehearsal showed most of what the seats hear comes straight off the stage.",
  "ears.high": "Hearing dose is high for the time so far.",
  "mixer.analog": "The mixer is analog.",
  "mixer.digital": "The mixer is digital.",
  "gear.geq": "A graphic EQ is on the main speakers.",
};

/** The longest a check may wait for a reading to settle, whatever the metric. */
export const MAX_CHECK_WINDOW_SECONDS = 30;

export function isKnownMetric(name: string): boolean {
  return Object.hasOwn(METRICS, name);
}
export function isKnownFlag(name: string): boolean {
  return Object.hasOwn(FLAGS, name);
}
