import type { Instrument, Moment } from "@eti/ml";
import { BEAT_ENTRIES, DOMINANT_ROLE_OF, VOICE_ENTRIES, anyPlaying, bankInstruments } from "./entry-roles";
import type { Situation } from "@eti/knowledge";
import type { AnalysisFrame } from "./pipeline";
import type { InstrumentState } from "./instrument-tracker";
import type { RoomSummary } from "./room";
import type { BalanceReading } from "./balance";
import { BALANCE_GROUPS, loudnessForMoment, MOMENT_LOUDNESS } from "./targets";
import { toneView } from "./tone";

/**
 * Turns everything the engine knows into the plain values the problem bank tests against. Each
 * metric is a number or null; null means "not measured" and a rule never fires on it. Where a
 * metric is an approximation rather than a direct reading, the comment says so, so Daniel's
 * review of the rules knows what they stand on.
 */

export interface SituationInput {
  frame: AnalysisFrame;
  moment: Moment | null;
  instruments: readonly InstrumentState[] | null;
  /** The hearing-balance estimate, or null when no band has been taught or it is not yet ready. */
  balance?: BalanceReading | null;
  /** From the recogniser's rhythm tracker, 0 to 1, or null when recognition is off. */
  speechModulation: number | null;
  /** The phone's calibration offset, or null when it has not been calibrated. */
  offsetDb: number | null;
  /** Share of the daily hearing limit used so far. */
  doseFraction: number;
  room: RoomSummary | null;
  mixerKind: "analog" | "digital";
  gearGeq: boolean;
  /**
   * From the program gate. While false, nothing is playing: level, tone, low-end, balance and
   * clarity verdicts are null so a quiet room's mic hiss and handling are never judged as music.
   * The raw levels, the dose and everything about feedback stay.
   */
  programPresent: boolean;
  /** The level reader's latest reading of the singer against the band, or null or missing without one. */
  voiceLevel?: VoiceLevelReading | null;
  /** The stage check in rehearsal showed most of the loudness comes straight off the stage (stage-check.ts). Missing: not known. */
  stageDominant?: boolean;
}

/**
 * How far the singer sits under the loudest other part, from the level reader that shares the ear's network
 * (training/scripts/ear_levels.py). On real songs heard through a church, a reading under `buriedBelowDb` was a
 * singer truly more than 6 dB under the band 90% of the times it was made.
 */
export interface VoiceLevelReading {
  /** The singer's level minus the loudest other part's, dB, as the seat hears them. */
  gapDb: number;
  /** The reading at or under which the singer is called buried, from the model's own file. */
  buriedBelowDb: number;
  /** When the reading was taken, on the same clock as the frames. */
  timeSeconds: number;
  /** The part furthest past its too-loud line against the singer, when the reader can say so. */
  loud?: { role: string; pastDb: number } | null;
  /** Per tone zone, the part that carries it, with how far past its line that part's share is. */
  culprits?: Partial<Record<CulpritZone, { role: string; pastShare: number }>>;
}

export type CulpritZone = "warmth" | "body" | "clarity";

/** A level reading older than this is not used: the reader gives one every two seconds while it runs. */
const VOICE_LEVEL_FRESH_SECONDS = 6;

export interface SituationBuilder {
  update(input: SituationInput): Situation;
  reset(): void;
}

/** Samples of (time, value) kept for a fixed number of seconds. */
class Window {
  private times: number[] = [];
  private values: number[] = [];
  constructor(private readonly seconds: number) {}
  push(t: number, v: number): void {
    this.times.push(t);
    this.values.push(v);
    while (this.times.length > 0 && (this.times[0] as number) < t - this.seconds) {
      this.times.shift();
      this.values.shift();
    }
  }
  quantile(q: number): number | null {
    if (this.values.length < 5) return null;
    const sorted = [...this.values].sort((a, b) => a - b);
    return sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))] as number;
  }
  first(): number | null {
    return this.values[0] ?? null;
  }
  last(): number | null {
    return this.values[this.values.length - 1] ?? null;
  }
  clear(): void {
    this.times = [];
    this.values = [];
  }
}

/** Seconds a thump heard with no voice and no kit keeps the "hold the phone still" call up. Provisional. */
const HANDLING_THUMP_HOLD_SECONDS = 3;
/** Readings that stay while nothing is playing: they are measurements, not verdicts on the music. */
const RAW_WHEN_CLOSED: ReadonlySet<string> = new Set(["level.spl_a", "level.dbfs", "level.dose_fraction", "guard.confidence"]);
const RAW_FLAGS_WHEN_CLOSED: ReadonlySet<string> = new Set(["ears.high", "level.clipping", "feedback.ringing", "feedback.building", "guard.handling_thumps", "mixer.analog", "mixer.digital", "gear.geq"]);


/** The instrument that stands out most in the class scores. Used to say which channel to touch for a band-wide problem. */
export function dominantRole(instruments: readonly InstrumentState[] | null): string | null {
  if (!instruments) return null;
  let best: { role: string; score: number } | null = null;
  for (const i of instruments) {
    const role = DOMINANT_ROLE_OF[i.id];
    if (role && i.present === true && (best === null || i.score > best.score)) best = { role, score: i.score };
  }
  return best?.role ?? null;
}

function bandLevel(centres: number[], levels: number[], from: number, to: number): number | null {
  const picked: number[] = [];
  centres.forEach((c, i) => {
    const v = levels[i];
    if (c >= from && c <= to && v !== undefined && Number.isFinite(v)) picked.push(v);
  });
  if (picked.length === 0) return null;
  return 10 * Math.log10(picked.reduce((s, v) => s + Math.pow(10, v / 10), 0) / picked.length);
}

export function createSituationBuilder(): SituationBuilder {
  const level = new Window(20);
  const kicks = new Window(30);
  const thumps = new Window(30);
  let tailSince: number | null = null;
  // Thumps are counted only while a voice is heard: a pop or a breath on a mic. Without a voice they are the phone being handled.
  let lastKickCount: number | null = null;
  let thumpTotal = 0;
  let handlingThumpAt: number | null = null;

  return {
    update(input) {
      const { frame, moment, offsetDb } = input;
      const t = frame.timeSeconds;
      const metrics: Record<string, number | null> = {};
      const flags: Record<string, boolean> = {};
      const open = input.programPresent;

      // Low thumps: counted while a voice is heard, handling noise when none is and no kit explains them.
      // With no recogniser running there is nobody to ask, so every thump counts as before and none is called handling.
      const voiceKnown = input.instruments !== null;
      const heardNow = (id: string): boolean => input.instruments?.find((i) => i.id === id)?.present === true;
      const voiceHeard = VOICE_ENTRIES.some(heardNow);
      const kitHeard = BEAT_ENTRIES.some(heardNow);
      const newKicks = lastKickCount === null ? 0 : Math.max(0, frame.lowEnd.kickCount - lastKickCount);
      lastKickCount = frame.lowEnd.kickCount;
      if (newKicks > 0) {
        if (!voiceKnown || voiceHeard) thumpTotal += newKicks;
        // While music or speech is playing, a low thump the recogniser cannot place is a bass note or a kick
        // it missed (a phone speaker or a far seat hides the kit), not a hand. Calling it handling dropped
        // listening quality to 20% through whole songs (Daniel, 19 Dec 2026). A knock is still caught when
        // nothing is playing, and the listen guard catches a knock under music by its sub-25 Hz thump.
        else if (!kitHeard && !open) handlingThumpAt = t;
      }
      flags["guard.handling_thumps"] = handlingThumpAt !== null && t - handlingThumpAt < HANDLING_THUMP_HOLD_SECONDS;

      // Level
      const spl = offsetDb !== null && Number.isFinite(frame.level.aSlowDbfs) ? frame.level.aSlowDbfs + offsetDb : null;
      metrics["level.spl_a"] = spl;
      // Uncalibrated overall level, so the decision layer can tell when the music itself moved while a fix was being checked.
      metrics["level.dbfs"] = Number.isFinite(frame.level.aSlowDbfs) && frame.level.aSlowDbfs > -90 ? frame.level.aSlowDbfs : null;
      let over: number | null = null;
      let under: number | null = null;
      if (open && spl !== null && moment !== null) {
        const range = MOMENT_LOUDNESS[moment];
        over = spl - range.high;
        under = range.low - spl;
      }
      metrics["level.over_moment_db"] = over;
      metrics["level.under_moment_db"] = under;
      metrics["level.dose_fraction"] = input.doseFraction;
      flags["level.too_loud_for_moment"] = open && spl !== null && loudnessForMoment(moment, spl) === "too-loud";
      flags["level.too_quiet_for_moment"] = open && spl !== null && moment !== null && loudnessForMoment(moment, spl) === "too-quiet";
      flags["ears.high"] = input.doseFraction >= 0.5;
      flags["level.stage_dominant"] = input.stageDominant === true;
      flags["level.clipping"] = frame.guard.issues.includes("clipping");

      // Swings and peaks over the last 20 seconds of the slow A-weighted level (dBFS, so no calibration is needed).
      // Nothing playing means no swing to measure, and what was heard before the gate closed is not carried into the next piece.
      if (!open) level.clear();
      else if (Number.isFinite(frame.level.aSlowDbfs) && frame.level.aSlowDbfs > -70) level.push(t, frame.level.aSlowDbfs);
      const p90 = level.quantile(0.9);
      const p10 = level.quantile(0.1);
      const p50 = level.quantile(0.5);
      const max = level.quantile(0.99);
      metrics["level.swing_db"] = p90 !== null && p10 !== null ? p90 - p10 : null;
      metrics["level.peak_jump_db"] = max !== null && p50 !== null ? max - p50 : null;
      // Telling pumping from the music's own movement needs a trained model. Not measured yet.
      metrics["level.pumping_db"] = null;

      // Tone zones against target. Positive is too much.
      const tone = toneView(frame.bands.centres, frame.bands.levelsDb, moment);
      for (const zone of ["boom", "warmth", "body", "clarity", "air"] as const) {
        metrics[`zone.${zone}.dev_db`] = tone?.zones.find((z) => z.name.toLowerCase() === zone)?.deviationDb ?? null;
      }
      const { centres, levelsDb } = frame.bands;
      // Approximation: the 1 to 1.25 kHz bands against the bands either side. A honk in a voice stands out from them.
      const honk = bandLevel(centres, levelsDb, 900, 1300);
      const around = [bandLevel(centres, levelsDb, 500, 700), bandLevel(centres, levelsDb, 1600, 2200)].filter((v): v is number => v !== null);
      metrics["tone.nasal_db"] = honk !== null && around.length === 2 ? honk - (around[0]! + around[1]!) / 2 : null;

      // Feedback
      const top = frame.feedback.tones[0];
      const ringing = frame.feedback.status === "ringing";
      metrics["feedback.risk"] = ringing ? 1 : frame.feedback.status === "watching" ? 0.4 : 0;
      metrics["feedback.freq_hz"] = top ? top.frequency : null;
      flags["feedback.ringing"] = ringing;
      // A tone the tracker sees climbing as a ring climbs (steady pitch, growth that does not slow), not any wobble upwards.
      flags["feedback.building"] = !ringing && frame.feedback.status === "watching" && frame.feedback.tones.some((t) => t.building);
      // Approximation of a tail: how long a tone has been tracked without ever ringing. A held note is filtered out by the tracker itself.
      if (frame.feedback.status === "watching") tailSince ??= t;
      else tailSince = null;
      metrics["feedback.tail_s"] = tailSince === null ? 0 : t - tailSince;

      // Low end
      metrics["lowend.kick_punch_db"] = frame.lowEnd.coveredSeconds >= 1.5 ? frame.lowEnd.punchDb : null;
      kicks.push(t, frame.lowEnd.kickCount);
      const kickNow = kicks.last();
      const kickThen = kicks.first();
      const counted = kickNow !== null && kickThen !== null ? kickNow - kickThen : null;
      metrics["lowend.kick_count"] = counted;
      thumps.push(t, thumpTotal);
      const thumpNow = thumps.last();
      const thumpThen = thumps.first();
      metrics["lowend.thump_count"] = thumpNow !== null && thumpThen !== null ? thumpNow - thumpThen : null;
      // A kick weaker than 6 dB over the steady bass is being buried; this is how far under that line it sits.
      metrics["lowend.sustained_over_punch_db"] = frame.lowEnd.coveredSeconds >= 1.5 ? 6 - frame.lowEnd.punchDb : null;
      // Energy under 40 Hz is below the first analysis band (50 Hz). Not measured until a dedicated low band exists.
      metrics["lowend.rumble_db"] = null;

      // Voice
      metrics["sibilance.ratio_db"] = frame.sibilance.ratioDb;
      metrics["speech.modulation"] = input.speechModulation;
      const clarity = metrics["zone.clarity.dev_db"];
      const warmth = metrics["zone.warmth.dev_db"];
      metrics["speech.clarity_gap_db"] = clarity === null || clarity === undefined ? null : -clarity + 0.5 * Math.max(0, warmth ?? 0);

      // Mains hum at 50 Hz (Nigeria's mains) and its second harmonic, against the bands beside them.
      const hum50 = bandLevel(centres, levelsDb, 48, 53);
      const next50 = bandLevel(centres, levelsDb, 60, 66);
      const hum100 = bandLevel(centres, levelsDb, 95, 105);
      const beside100 = [bandLevel(centres, levelsDb, 78, 82), bandLevel(centres, levelsDb, 120, 130)].filter((v): v is number => v !== null);
      const h1 = hum50 !== null && next50 !== null ? hum50 - next50 : null;
      const h2 = hum100 !== null && beside100.length === 2 ? hum100 - (beside100[0]! + beside100[1]!) / 2 : null;
      metrics["noise.hum_db"] = h1 === null && h2 === null ? null : Math.max(h1 ?? -99, h2 ?? -99);
      metrics["noise.hiss_db"] = metrics["zone.air.dev_db"] ?? null;
      // Which open mic adds noise cannot be told from one phone. Not measured.
      metrics["noise.floor_db"] = null;

      // Room, from the soundcheck
      metrics["room.rt60_s"] = input.room?.rt60Seconds ?? null;
      metrics["room.bass_build_up_db"] = input.room?.bassBuildUp?.aboveNeighboursDb ?? null;
      metrics["room.ring_risk_hz"] = input.room?.ringRisks[0]?.hz ?? null;

      // Balance
      // Measured only against templates taught in the line check, and only when the estimate is trusted.
      // Each value is dB outside the allowed range for this moment: positive is too loud, negative is lost.
      const bal = input.balance && input.balance.trusted ? input.balance : null;
      metrics["balance.confidence"] = input.balance?.confidence ?? null;
      metrics["balance.dominance_db"] = bal ? (bal.dominant?.overDb ?? 0) : null;
      for (const g of BALANCE_GROUPS) metrics[`balance.${g}_off_db`] = bal ? (bal.offDb[g] ?? null) : null;
      const present = (id: string): boolean => input.instruments?.find((i) => i.id === id)?.present === true;
      const keysPlaying = present("keys");
      const voicePlaying = present("lead-vocal") || present("backing-vocals") || present("speech");
      const body = metrics["zone.body.dev_db"];
      // Approximation: keys and a voice together with the body and low-middle zones running high means keys are filling the voice range.
      metrics["band.vocal_cover_db"] = keysPlaying && voicePlaying && body !== null && body !== undefined ? Math.max(body, warmth ?? -99) : null;
      // How far past the "buried" line the level reader puts the singer: positive is buried. Only while a voice is
      // named, so a song with no singer is never read as one whose singer is lost.
      const voiceNamed = anyPlaying(input.instruments, VOICE_ENTRIES) === true;
      const reading = input.voiceLevel ?? null;
      const fresh = reading !== null && frame.timeSeconds - reading.timeSeconds <= VOICE_LEVEL_FRESH_SECONDS && Number.isFinite(reading.gapDb) ? reading : null;
      metrics["band.voice_buried_db"] = voiceNamed && fresh ? fresh.buriedBelowDb - fresh.gapDb : null;
      // A part over the singer only means something while a singer is named.
      metrics["band.part_over_db"] = voiceNamed && fresh ? (fresh.loud?.pastDb ?? null) : null;
      for (const zone of ["warmth", "body", "clarity"] as const) metrics[`tone.part_${zone}`] = fresh?.culprits?.[zone]?.pastShare ?? null;

      metrics["guard.confidence"] = frame.guard.confidence;

      flags["mixer.analog"] = input.mixerKind === "analog";
      flags["mixer.digital"] = input.mixerKind === "digital";
      flags["gear.geq"] = input.gearGeq;

      if (!open) {
        // Nothing is playing, so nothing about the music is judged. The raw levels stay (the numbers panel shows them as room
        // noise), and so do the dose, the soundcheck's room figures and everything about feedback, which never waits.
        for (const key of Object.keys(metrics)) if (!RAW_WHEN_CLOSED.has(key) && !key.startsWith("feedback.") && !key.startsWith("room.")) metrics[key] = null;
        for (const key of Object.keys(flags)) if (!RAW_FLAGS_WHEN_CLOSED.has(key)) flags[key] = false;
        kicks.clear();
        thumps.clear();
      }

      const instruments: Partial<Record<Instrument, boolean | null>> = bankInstruments(input.instruments);
      return { metrics, flags, moment, instruments, programPresent: open };
    },
    reset() {
      level.clear();
      kicks.clear();
      thumps.clear();
      tailSince = null;
      lastKickCount = null;
      thumpTotal = 0;
      handlingThumpAt = null;
    },
  };
}
