import type { AnalysisFrame, BalanceGroup, BalanceReading, Card, ClarityReading, DecisionState } from "@eti/engine";
import { minReliableHz } from "@eti/dsp";
import { MOMENT_LOUDNESS, loudnessForMoment } from "@eti/engine";
import { spoken, withThe } from "@eti/knowledge";
import type { Moment } from "@eti/ml";
import { guardNote } from "./live";
import { ZONES } from "./tone";

/**
 * The one answer at the top of the Live screen, and the four plain tiles under it. Pure, so the
 * words can be tested without a screen. The answer is one of a short list: Sounding good, a fix
 * in the PR 4 words, feedback, waiting, or hold the phone still.
 */

export type AnswerKind = "good" | "fix" | "feedback" | "checking" | "result" | "waiting" | "hold" | "unsure" | "cooling";

export interface Answer {
  kind: AnswerKind;
  text: string;
  /** Only an answer that asks the volunteer to act is orange. */
  act: boolean;
  /** Where the control is, under a fix or a feedback answer. */
  where: string | null;
  /** The two buttons belong to a fix that has not been done yet. */
  canDoIt: boolean;
  /** A quiet line under the answer, such as the listening line after "I did it". */
  note: string | null;
  /** The card this answer is about, for the buttons. */
  card: Card | null;
}

/** A-weighted level in dBFS below which the room is taken to be silent when the phone is not calibrated. */
const SILENT_DBFS = -65;

const RESULT_WORDS: Partial<Record<Card["state"], string>> = {
  helped: "That helped.",
  "no-change": "No change.",
  worse: "That made it worse. Put it back.",
  unclear: "Couldn't tell. The music changed.",
  undone: "Put back.",
};

function feedbackThing(card: Card | undefined): string {
  const name = card?.advice.channel?.name;
  if (!name) return "the main voice";
  return withThe(name);
}

export interface AnswerInput {
  frame: AnalysisFrame | null;
  decision: DecisionState;
  /** dB(A) SPL, or null without calibration. */
  level: number | null;
  moment: Moment | null;
  /** False while nothing is playing: the answer is "Waiting for the music", never "Sounding good". */
  programPresent?: boolean;
}

/** Long checks say so, so a volunteer is not left wondering whether Etí has stopped. Rounded to 5 s because the real wait varies. */
export function listeningNote(windowSeconds: number | null): string {
  if (windowSeconds === null || windowSeconds <= 10) return "Listening for the change.";
  return `Listening for the change. This one takes about ${Math.round(windowSeconds / 5) * 5} seconds.`;
}

export function answerFor(input: AnswerInput): Answer {
  const { frame, decision, level, moment } = input;
  const base = { where: null, canDoIt: false, note: null, card: null, act: false };
  if (frame === null) return { ...base, kind: "waiting", text: "Starting to listen." };

  const front = decision.cards[0];
  const ringing = frame.feedback.status === "ringing";
  // Feedback comes first and is never held back by a check or a settle.
  if (ringing) {
    const todo = decision.cards.find((c) => c.state === "todo" && c.problemId.includes("feedback"));
    return { ...base, kind: "feedback", act: true, text: `Feedback. Turn down ${feedbackThing(todo)} now.`, where: todo?.advice.where ?? null, canDoIt: todo !== undefined, card: todo ?? null };
  }

  const guard = frame.guard.issues[0];
  if (guard === "handling") return { ...base, kind: "hold", text: "Hold the phone still." };
  if (guard !== undefined) return { ...base, kind: "unsure", text: guardNote(frame.guard) ?? "Etí is not sure right now." };

  if (front) {
    if (front.state === "todo") return { ...base, kind: "fix", act: true, text: front.advice.instruction, where: front.advice.where, canDoIt: true, card: front };
    if (front.state === "checking") {
      return { ...base, kind: "checking", text: front.advice.instruction, note: listeningNote(front.windowSeconds), card: front };
    }
    const result = RESULT_WORDS[front.state];
    if (result) return { ...base, kind: "result", act: front.state === "worse", text: result, card: front };
  }
  if (decision.status === "cooling") return { ...base, kind: "cooling", text: "Give it a moment." };
  if (decision.status === "unsure") return { ...base, kind: "unsure", text: "Etí is not sure right now." };
  // The gate says nothing is playing: a quiet room is never "Sounding good", and nothing is judged.
  if (input.programPresent === false) return { ...base, kind: "waiting", text: "Waiting for the music." };
  // Nothing playing, or nothing to judge yet: say so rather than praise a silent room.
  // Without calibration there is no dB(A), so silence is judged from the raw level instead of leaving an uncalibrated phone waiting forever.
  const quiet = level === null ? frame.level.aSlowDbfs < SILENT_DBFS : level < 45;
  if (moment === "silence-crowd" || quiet) return { ...base, kind: "waiting", text: "Waiting for the music." };
  return { ...base, kind: "good", text: "Sounding good." };
}

/**
 * While the room rings or the sound breaks up, every other reading is a reading of the fault. The four
 * tiles and the Ears line step back, and a note says why, so one orange line is the only thing asking for a move.
 */
export function readingsWait(frame: AnalysisFrame | null, decision: DecisionState): { why: "ringing" | "distortion"; note: string } | null {
  if (frame?.feedback.status === "ringing") return { why: "ringing", note: "Other readings wait until the ringing stops." };
  const distorting = decision.cards.some((c) => (c.state === "todo" || c.state === "checking") && (c.problemId === "clipping-distortion" || c.problemId === "voice-distorting"));
  if (distorting) return { why: "distortion", note: "Other readings wait until the sound stops breaking up." };
  return null;
}

/** "calibrate": the phone cannot say how loud until it is calibrated; the tile is the one place that says so. */
export type TileState = "right" | "off" | "waiting" | "calibrate";

export interface Tile {
  id: "loud" | "voice" | "band" | "low" | "words";
  name: string;
  word: string;
  state: TileState;
  /** A thin bar with a shaded right zone, 0 to 100, when something was measured. */
  bar: { level: number; zoneLeft: number; zoneWidth: number } | null;
  /** Only the words tile: the index and the ratio behind the word, for Show numbers. */
  engineer?: string;
}

const VOICE_BURIED = new Set(["lead-vocal-buried", "keys-covering-vocals", "pastor-speech-unclear", "backing-overpowering-lead", "choir-unclear", "crowd-noise-covering-speech"]);
const VOICE_HARSH = new Set(["harsh-upper-mids", "sibilance", "nasal-vocal", "too-bright-hissy", "plosives"]);
const BAND_OFF = new Set(["instrument-dominating", "drums-dominating", "organ-swamping", "bass-guitar-too-loud", "guitar-or-violin-lost", "talking-drum-too-loud", "talking-drum-too-soft", "instrument-peaks-jumping"]);

const clamp = (n: number): number => Math.max(0, Math.min(100, n));

export interface TilesInput {
  frame: AnalysisFrame | null;
  decision: DecisionState;
  level: number | null;
  moment: Moment | null;
  /** Deviation of the low zone from its target, in dB, and whether it is high, low or good. */
  boom: { deviationDb: number; status: "high" | "low" | "good" } | null;
  /** Width of the good zone in dB either side of the target. */
  toleranceDb: number;
  /** Whether the band has been taught in the line check, and the latest balance reading. Missing means not taught. */
  balance?: { taught: boolean; reading: BalanceReading | null };
  /** Whether the room check was done, and the latest reading. The words tile is added only while someone is speaking. */
  clarity?: { hasRoom: boolean; reading: ClarityReading | null };
  /** False while nothing is playing: every tile says so and none gives a verdict. Left out, it means true. */
  programPresent?: boolean;
}

export const NOTHING_PLAYING = "Nothing playing";

/** The words tile: Clear, Mostly clear or Hard to follow, or an honest request for the room check. */
export function wordsTile(input: NonNullable<TilesInput["clarity"]>, silent: boolean): Tile {
  if (!input.hasRoom) return { id: "words", name: "Can people hear the words?", word: "Do the room check to see this.", state: "waiting", bar: null };
  if (silent || !input.reading) return { id: "words", name: "Can people hear the words?", word: "Listening", state: "waiting", bar: null };
  const r = input.reading;
  return { id: "words", name: "Can people hear the words?", word: r.word, state: r.word === "Clear" ? "right" : "off", bar: null, engineer: `STI ${r.sti.toFixed(2)}, speech ${r.snrDb.toFixed(1)} dB over the pauses` };
}

const GROUP_WORD: Record<BalanceGroup, string> = {
  "main-voice": "The main voice",
  backing: "The backing voices",
  choir: "The choir",
  keys: "The keys",
  organ: "The organ",
  kit: "The drums",
  bass: "The bass",
  guitar: "The guitar",
  violin: "The violin",
  horns: "The horns",
  perc: "The percussion",
  talking: "The talking drum",
};

const isPlural = (g: BalanceGroup): boolean => g === "backing" || g === "keys" || g === "kit" || g === "horns";

/** The band tile's word from the taught balance: honest about not knowing until the band has been taught and the estimate is steady. */
export function balanceWord(balance: TilesInput["balance"]): { word: string; state: TileState } {
  if (!balance || !balance.taught || !balance.reading || !balance.reading.trusted) return { word: "Not sure", state: "waiting" };
  const { reading } = balance;
  if (reading.dominant) return { word: `${GROUP_WORD[reading.dominant.group]} ${isPlural(reading.dominant.group) ? "are" : "is"} too loud`, state: "off" };
  let lost: { group: BalanceGroup; off: number } | null = null;
  for (const [group, off] of Object.entries(reading.offDb) as Array<[BalanceGroup, number | null]>) {
    if (off !== null && off < -3 && (lost === null || off < lost.off)) lost = { group, off };
  }
  return lost ? { word: `${GROUP_WORD[lost.group]} ${isPlural(lost.group) ? "are" : "is"} too quiet`, state: "off" } : { word: "Balanced", state: "right" };
}

export function tilesFor(input: TilesInput): Tile[] {
  const { frame, decision, level, moment, boom, toleranceDb, balance, clarity } = input;
  if (input.programPresent === false) {
    // The readings are still measured and shown under Show numbers as room noise; a verdict on the music needs music.
    const idle = (id: Tile["id"], name: string): Tile => ({ id, name, word: NOTHING_PLAYING, state: "waiting", bar: null });
    const tiles = [idle("loud", "How loud"), idle("voice", "The voice"), idle("band", "The band"), idle("low", "The low end")];
    if (moment === "speaking" && clarity) tiles.push(idle("words", "Can people hear the words?"));
    return tiles;
  }
  const open = decision.cards.filter((c) => c.state === "todo" || c.state === "checking");

  let loud: Tile;
  // Uncalibrated, this tile is the one place Live mentions calibration, and tapping it starts calibrating.
  if (level === null) loud = frame ? { id: "loud", name: "How loud", word: "Calibrate the phone once", state: "calibrate", bar: null } : { id: "loud", name: "How loud", word: "Waiting", state: "waiting", bar: null };
  else {
    const verdict = loudnessForMoment(moment, level);
    const range = moment ? MOMENT_LOUDNESS[moment] : { low: 70, high: 90 };
    // The bar spans 20 dB below the quiet end to 20 dB above the loud end, so the right zone sits in the middle.
    const lo = range.low - 20;
    const span = range.high - range.low + 40;
    loud = {
      id: "loud",
      name: "How loud",
      word: verdict === "too-loud" ? "Too loud" : verdict === "too-quiet" ? "Too quiet" : "Right",
      state: verdict === "just-right" ? "right" : "off",
      bar: { level: clamp(((level - lo) / span) * 100), zoneLeft: clamp(((range.low - lo) / span) * 100), zoneWidth: clamp(((range.high - range.low) / span) * 100) },
    };
  }

  const silent = frame !== null && frame.guard.issues.includes("silent");
  const voiceCard = open.find((c) => VOICE_BURIED.has(c.problemId) || VOICE_HARSH.has(c.problemId));
  const voice: Tile = !frame || silent
    ? { id: "voice", name: "The voice", word: "Waiting", state: "waiting", bar: null }
    : voiceCard
      ? { id: "voice", name: "The voice", word: VOICE_HARSH.has(voiceCard.problemId) ? "Harsh" : "Buried", state: "off", bar: null }
      : { id: "voice", name: "The voice", word: "Clear", state: "right", bar: null };

  const bandCard = open.find((c) => BAND_OFF.has(c.problemId));
  const band: Tile = !frame || silent
    ? { id: "band", name: "The band", word: "Waiting", state: "waiting", bar: null }
    : bandCard
      ? { id: "band", name: "The band", word: bandCard.advice.channel ? `${spoken(bandCard.advice.channel.name)} is off` : "Something is off", state: "off", bar: null }
      : { id: "band", name: "The band", ...balanceWord(balance), bar: null };

  const low: Tile = boom === null
    ? { id: "low", name: "The low end", word: "Waiting", state: "waiting", bar: null }
    : {
        id: "low",
        name: "The low end",
        word: boom.status === "high" ? "Too heavy" : boom.status === "low" ? "Too light" : "Right",
        state: boom.status === "good" ? "right" : "off",
        bar: { level: clamp(50 + boom.deviationDb * 4), zoneLeft: 50 - toleranceDb * 4, zoneWidth: toleranceDb * 8 },
      };
  const tiles = [loud, voice, band, low];
  if (moment === "speaking" && clarity) tiles.push(wordsTile(clarity, !frame || silent));
  return tiles;
}

/** The line under the feedback watch: calm, or the pitch it is watching or ringing at. */
export function feedbackWatchWord(feedback: AnalysisFrame["feedback"] | null): string {
  if (feedback === null) return "Calm";
  const top = feedback.tones[0];
  const hz = top ? (top.frequency >= 1000 ? `${(top.frequency / 1000).toFixed(1).replace(/\.0$/, "")} kHz` : `${Math.round(top.frequency)} Hz`) : "";
  if (feedback.status === "ringing" && top) return `Ringing near ${hz}`;
  if (feedback.status === "watching" && top) return `Watching ${hz}`;
  return "Calm";
}

/** The numbers an engineer wants, in order, for the "Show numbers" panel. */
/** The panel's heading: the readings are the same either way, but with nothing playing they are the room's own noise. */
export function numbersHeading(programPresent: boolean): string {
  return programPresent ? "Numbers" : "Room noise";
}

/** The meter time constants, spelled out so every number says what window it covers. */
export const SLOW_METER = "slow, 1 s";
export const FAST_METER = "fast, 125 ms";
/** Phone mics roll off below about this, so what they show there is approximate. */
export const PHONE_MIC_FLOOR_HZ = 100;
/** The FFT behind the band readings, so the lowest reliable band can be named. */
const BAND_FFT_SIZE = 16384;

export type NumberLine = { label: string; value: string; note?: string };

/**
 * The numbers an engineer wants, in order, for the "Show numbers" panel. Every line says what it is: calibrated or
 * relative, its weighting and its time window. A reading that cannot be made shows "--" and why, never a guess.
 */
export function numberLines(frame: AnalysisFrame, offsetDb: number | null): NumberLine[] {
  const fmt = (v: number): string => v.toFixed(1);
  const calibrated = offsetDb !== null;
  const kind = calibrated ? "calibrated" : "approximate, phone not calibrated";
  // Without calibration the level is still shown, but as what it is: a level against the phone's own full scale.
  const level = (dbfs: number, weighting: "A" | "C"): string => {
    if (!Number.isFinite(dbfs)) return "-- (nothing measured yet)";
    return calibrated ? `${fmt(dbfs + (offsetDb as number))} dB(${weighting})` : `${fmt(dbfs)} dBFS(${weighting}), relative`;
  };
  const lines: NumberLine[] = [
    { label: "LAeq 1 min", value: level(frame.leqA.leq1, "A"), note: `A-weighted, 1 min window, ${kind}` },
    { label: "LAeq 10 min", value: level(frame.leqA.leq10, "A"), note: `A-weighted, 10 min window, ${kind}` },
    { label: "LAeq 60 min", value: level(frame.leqA.leq60, "A"), note: `A-weighted, 60 min window, ${kind}` },
    { label: `dB(A) now (${SLOW_METER})`, value: level(frame.level.aSlowDbfs, "A"), note: `A-weighted, ${SLOW_METER}, ${kind}` },
    { label: `dB(C) now (${SLOW_METER})`, value: level(frame.level.cSlowDbfs, "C"), note: `C-weighted, ${SLOW_METER}, ${kind}` },
    {
      label: "Short-term loudness (3 s)",
      value: Number.isFinite(frame.loudness.shortTermLufs) ? `${fmt(frame.loudness.shortTermLufs)} LU, relative` : "-- (3 seconds not measured yet)",
      note: "K-weighted, 3 s window, relative to the phone's full scale, not to a broadcast target",
    },
    { label: "Confidence", value: `${Math.round(frame.guard.confidence * 100)}%` },
  ];
  if (!calibrated) lines.push({ label: "Calibration", value: "phone not calibrated", note: "Levels above are approximate until the phone is calibrated" });
  for (const tone of frame.feedback.tones.slice(0, 3)) lines.push({ label: "Feedback candidate", value: `${Math.round(tone.frequency)} Hz, ${tone.growthDbPerSecond >= 0 ? "+" : ""}${tone.growthDbPerSecond.toFixed(1)} dB per second` });
  return lines;
}

/**
 * The raw third-octave levels, unshaped: energy summed across each band, relative to the phone's full scale. A band
 * below what the analysis can resolve says so, and a band below 100 Hz is marked as approximate on a phone mic.
 * Nothing is boosted to make up for the phone's roll-off.
 */
export function bandLines(centres: readonly number[], levelsDb: readonly number[], sampleRate = 48000): Array<{ hz: number; value: string }> {
  const reliable = minReliableHz(BAND_FFT_SIZE, sampleRate, 3);
  return centres.map((hz, i) => {
    if (hz < reliable) return { hz, value: "not reliable on this phone" };
    const v = levelsDb[i];
    if (v === undefined || !Number.isFinite(v)) return { hz, value: "-- (no reading)" };
    return { hz, value: `${v.toFixed(1)} dBFS (Z, 1 s)${hz < PHONE_MIC_FLOOR_HZ ? ", approximate on a phone mic" : ""}` };
  });
}

export interface RtaPoint {
  hz: number;
  /** Level relative to the middle of the spectrum, in dB, on the same footing as the target. */
  levelDb: number;
  targetDb: number;
}

function energyMeanDb(levels: number[]): number | null {
  const finite = levels.filter((v) => Number.isFinite(v));
  if (finite.length === 0) return null;
  return 10 * Math.log10(finite.reduce((s, v) => s + Math.pow(10, v / 10), 0) / finite.length);
}

/**
 * The third-octave curve against the target, for the numbers panel. Levels are made relative the same
 * way the tone judgement does it (Body and Clarity as the reference), so the line and the dashes are
 * honestly comparable. Returns null without the middle of the spectrum.
 */
export function rtaView(centres: readonly number[], levelsDb: readonly number[]): RtaPoint[] | null {
  const inRange = (from: number, to: number): number[] => centres.flatMap((fc, i) => (fc >= from && fc < to && levelsDb[i] !== undefined ? [levelsDb[i] as number] : []));
  const body = energyMeanDb(inRange(400, 1000));
  const clarity = energyMeanDb(inRange(1000, 5000));
  if (body === null || clarity === null) return null;
  const reference = (body - ZONES[2]!.targetDb + (clarity - ZONES[3]!.targetDb)) / 2;
  return centres.map((hz, i) => {
    const zone = ZONES.find((z) => hz >= z.fromHz && hz < z.toHz);
    return { hz, levelDb: (levelsDb[i] ?? -120) - reference, targetDb: zone ? zone.targetDb : NaN };
  });
}
