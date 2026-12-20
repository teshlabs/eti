import type { AnalysisFrame, Card, ClarityReading, GuardIssue, ListeningQuality, ZoneReading } from "@eti/engine";
import { METRICS, getProblem } from "@eti/knowledge";

/**
 * What Show numbers shows: the readings an engineer would ask for, grouped the way they would ask
 * ("what is behind this fix", "is anything ringing", "how loud", "how does it sit against the target").
 * Every row is a plain label, one value with its unit, and at most one short line of detail. No raw
 * browser output, no code-shaped text. Pure, so every line is tested without a screen.
 */

export type ReadingTone = "plain" | "off" | "danger";

export interface Reading {
  label: string;
  value: string;
  detail?: string;
  tone?: ReadingTone;
}

export interface ReadingGroup {
  id: "fix" | "feedback" | "level" | "tone" | "words" | "listening";
  title: string;
  rows: Reading[];
  /** One line under the group, when the whole group needs the same caveat. */
  note?: string;
}

export interface ReadingsInput {
  frame: AnalysisFrame;
  /** Calibration offset from dBFS to dB SPL, or null when the phone is not calibrated. */
  offsetDb: number | null;
  /** The card at the front, if any: a fix to do, being checked, or just judged. */
  card: Card | null;
  /** The engine's latest measured values, by metric id. */
  metrics: Readonly<Record<string, number | null | undefined>>;
  /** The five tone zones, or null when there is not enough sound to judge them. */
  zones: readonly ZoneReading[] | null;
  toleranceDb: number;
  clarity: ClarityReading | null;
  /** False while nothing is playing: the tone group is left out, and levels are the room's own noise. */
  programPresent: boolean;
  /** Moment in words ("Worship") and how it was picked ("picked up automatically"), or null when not known. */
  moment: { label: string; how: string } | null;
  /** One line about the microphone path, already in words ("48 kHz, one channel, phone processing off"). */
  microphone: string | null;
  /** The listening-quality meter's figure and its causes. When absent, the figure falls back to the guard's confidence. */
  quality?: ListeningQuality | null;
}

const one = (v: number): string => v.toFixed(1);
const signed = (v: number, digits = 1): string => `${v > 0 ? "+" : v < 0 ? "-" : ""}${Math.abs(v).toFixed(digits)}`;

/** A pitch the way an engineer reads it off a graphic EQ: 315 Hz, 2.5 kHz, 12.5 kHz. */
export function formatHz(hz: number): string {
  if (hz < 1000) return `${Math.round(hz)} Hz`;
  const k = hz / 1000;
  const text = k < 10 ? k.toFixed(2).replace(/0$/, "").replace(/\.0$/, "") : k.toFixed(1).replace(/\.0$/, "");
  return `${text} kHz`;
}

/** ISO third-octave centres, the sliders on a 31-band graphic EQ. */
export const GEQ_BANDS = [20, 25, 31.5, 40, 50, 63, 80, 100, 125, 160, 200, 250, 315, 400, 500, 630, 800, 1000, 1250, 1600, 2000, 2500, 3150, 4000, 5000, 6300, 8000, 10000, 12500, 16000, 20000] as const;

/** The graphic EQ slider nearest a pitch, on a log scale, because the sliders are spaced in octaves. */
export function nearestGeqBand(hz: number): number {
  let best: number = GEQ_BANDS[0];
  for (const band of GEQ_BANDS) if (Math.abs(Math.log2(hz / band)) < Math.abs(Math.log2(hz / best))) best = band;
  return best;
}

function geqLabel(band: number): string {
  return band < 1000 ? `${band} Hz` : `${String(band / 1000)} kHz`;
}

const ISSUE_WORDS: Record<GuardIssue, string> = {
  clipping: "the microphone is overloading",
  silent: "no sound is reaching the microphone",
  handling: "the phone is being handled",
  covered: "the microphone looks covered",
};

/** The short name of a metric: the first sentence of what it means, which already names it in plain words. */
export function metricName(metric: string): string {
  const means = METRICS[metric]?.means;
  if (!means) return metric;
  const first = means.split(". ")[0] ?? means;
  return first.replace(/\.$/, "");
}

/** A metric value with its unit, the way the panel shows it: "+5.2 dB", "0.62", "1.8 s", "2.5 kHz". */
export function metricValue(metric: string, value: number): string {
  const unit = METRICS[metric]?.unit;
  switch (unit) {
    case "dB":
      return `${signed(value)} dB`;
    case "dBFS":
      return `${one(value)} dBFS`;
    case "dB(A)":
      return `${one(value)} dB(A)`;
    case "Hz":
      return formatHz(value);
    case "seconds":
      return `${one(value)} s`;
    case "fraction":
      return `${Math.round(value * 100)}%`;
    case "0 to 1":
      return value.toFixed(2);
    case "count":
      return String(Math.round(value));
    default:
      return one(value);
  }
}

function fixGroup(card: Card, metrics: ReadingsInput["metrics"]): ReadingGroup | null {
  const problem = getProblem(card.problemId);
  const verify = problem?.verify;
  const rows: Reading[] = [];
  if (verify) {
    const unit = METRICS[verify.metric]?.unit;
    const by = unit === "dB" ? `${one(verify.by)} dB` : metricValue(verify.metric, verify.by).replace(/^\+/, "");
    if (card.before !== null && card.after !== null) {
      rows.push({ label: "Before", value: metricValue(verify.metric, card.before), detail: metricName(verify.metric) });
      rows.push({ label: "After", value: metricValue(verify.metric, card.after), detail: `Etí wanted it to ${verify.expect === "drop" ? "drop" : "rise"} by ${by}` });
    } else {
      const now = metrics[verify.metric];
      rows.push({
        label: "Measured now",
        value: now === null || now === undefined ? "Not measured yet" : metricValue(verify.metric, now),
        detail: metricName(verify.metric),
        tone: "off",
      });
      rows.push({ label: "Counts as fixed", value: `${verify.expect === "drop" ? "Drops" : "Rises"} by ${by}` });
    }
  }
  rows.push({ label: "How sure", value: `${Math.round(card.confidence * 100)}%` });
  return rows.length > 0 ? { id: "fix", title: `Behind this fix: ${card.title.replace(/\.$/, "").toLowerCase()}`, rows } : null;
}

function feedbackGroup(frame: AnalysisFrame): ReadingGroup {
  const tones = frame.feedback.tones.slice(0, 3);
  if (tones.length === 0) return { id: "feedback", title: "Feedback", rows: [{ label: "Tones building", value: "None" }] };
  const rows = tones.map((t, i): Reading => {
    const growth = t.growthDbPerSecond;
    const ringing = t.state === "ringing";
    return {
      label: tones.length === 1 ? (ringing ? "Ringing" : "Building") : `${ringing ? "Ringing" : "Building"}, tone ${i + 1}`,
      value: formatHz(t.frequency),
      detail: `${growth >= 0.05 ? `Growing ${one(growth)} dB a second` : growth <= -0.05 ? `Falling ${one(-growth)} dB a second` : "Steady"}, for ${one(t.ageSeconds)} s. Nearest graphic EQ slider ${geqLabel(nearestGeqBand(t.frequency))}.`,
      tone: ringing ? "danger" : "off",
    };
  });
  return { id: "feedback", title: "Feedback", rows };
}

function levelGroup(frame: AnalysisFrame, offsetDb: number | null, programPresent: boolean): ReadingGroup {
  const calibrated = offsetDb !== null;
  const lvl = (dbfs: number, weighting: "A" | "C"): string => {
    if (!Number.isFinite(dbfs)) return "Not measured yet";
    return calibrated ? `${one(dbfs + (offsetDb as number))} dB(${weighting})` : `${one(dbfs)} dBFS`;
  };
  const rows: Reading[] = [
    { label: "Now, A-weighted", value: lvl(frame.level.aSlowDbfs, "A"), detail: "Slow meter, 1 s" },
    { label: "Now, C-weighted", value: lvl(frame.level.cSlowDbfs, "C"), detail: "Slow meter, 1 s" },
  ];
  if (Number.isFinite(frame.level.aSlowDbfs) && Number.isFinite(frame.level.cSlowDbfs)) {
    // C keeps the bass that A throws away, so the gap is how much of the level is low end.
    rows.push({ label: "Bass weight", value: `${signed(frame.level.cSlowDbfs - frame.level.aSlowDbfs)} dB`, detail: "C-weighted minus A-weighted" });
  }
  rows.push({ label: "Average, last minute", value: lvl(frame.leqA.leq1, "A"), detail: "A-weighted" });
  rows.push({ label: "Average, last 10 minutes", value: lvl(frame.leqA.leq10, "A"), detail: "A-weighted" });
  rows.push({
    label: "Loudness, last 3 s",
    value: Number.isFinite(frame.loudness.shortTermLufs) ? `${one(frame.loudness.shortTermLufs)} LUFS` : "Not measured yet",
    detail: "Against the phone's full scale",
  });
  const notes: string[] = [];
  if (!programPresent) notes.push("Nothing is playing, so these are the room's own noise.");
  if (!calibrated) notes.push("The phone is not calibrated, so levels are against its full scale (dBFS), not the room's sound pressure.");
  return { id: "level", title: "Level", rows, ...(notes.length > 0 ? { note: notes.join(" ") } : {}) };
}

const ZONE_RANGE: Record<ZoneReading["name"], string> = {
  Boom: "50 to 160 Hz",
  Warmth: "160 to 400 Hz",
  Body: "400 Hz to 1 kHz",
  Clarity: "1 to 5 kHz",
  Air: "5 to 20 kHz",
};

function toneGroup(zones: readonly ZoneReading[], toleranceDb: number): ReadingGroup {
  const rows = zones.map((z): Reading => ({
    label: z.name,
    value: `${signed(z.deviationDb)} dB`,
    detail: `${ZONE_RANGE[z.name]}. ${z.status === "good" ? "Inside the target" : z.status === "high" ? "Too much" : "Too little"}.`,
    tone: z.status === "good" ? "plain" : "off",
  }));
  return { id: "tone", title: "Tone against the target", rows, note: `0 dB is on target. Within ${toleranceDb} dB either way counts as right.` };
}

function wordsGroup(clarity: ClarityReading): ReadingGroup {
  return {
    id: "words",
    title: "Speech",
    rows: [
      { label: "Speech transmission index", value: clarity.sti.toFixed(2), detail: "0.60 and up is clear, 0.45 to 0.60 is mostly clear", tone: clarity.sti >= 0.6 ? "plain" : "off" },
      { label: "Speech above the pauses", value: `${one(clarity.snrDb)} dB` },
    ],
  };
}

function listeningGroup(input: ReadingsInput): ReadingGroup {
  const { frame } = input;
  const rows: Reading[] = [];
  if (input.moment) rows.push({ label: "What is happening", value: input.moment.label, detail: input.moment.how });
  if (input.quality) {
    const { score, reasons } = input.quality;
    // The two largest causes, each with the share it takes off, so the figure is explained rather than asserted.
    const detail = reasons
      .slice(0, 2)
      .map((r) => `Down ${Math.max(1, Math.round(r.penalty * 100))}%: ${r.words}`)
      .join(" ");
    rows.push({
      label: "Listening quality",
      value: `${Math.round(score * 100)}%`,
      ...(detail ? { detail } : {}),
      tone: score < 0.5 ? "off" : "plain",
    });
  } else {
    const issues = frame.guard.issues.map((i) => ISSUE_WORDS[i]);
    // Light peaks on the ceiling are not overload, but they are why the figure is under 100%, so say so.
    if (!frame.guard.issues.includes("clipping") && (frame.guard.clipFraction ?? 0) > 0) issues.push("the loudest peaks reach the top of the phone's range, so levels may read a little low");
    rows.push({
      label: "Listening quality",
      value: `${Math.round(frame.guard.confidence * 100)}%`,
      ...(issues.length > 0 ? { detail: `Lower because ${issues.join(" and ")}.` } : {}),
      tone: frame.guard.confidence < 0.5 ? "off" : "plain",
    });
  }
  if (input.microphone) rows.push({ label: "Microphone", value: input.microphone });
  return { id: "listening", title: "Listening", rows };
}

/** The groups in the order an engineer reads them: the current fix, ringing, level, tone, speech, then the listening itself. */
export function readingGroups(input: ReadingsInput): ReadingGroup[] {
  const groups: ReadingGroup[] = [];
  const fix = input.card ? fixGroup(input.card, input.metrics) : null;
  if (fix) groups.push(fix);
  groups.push(feedbackGroup(input.frame));
  groups.push(levelGroup(input.frame, input.offsetDb, input.programPresent));
  if (input.programPresent && input.zones) groups.push(toneGroup(input.zones, input.toleranceDb));
  if (input.clarity) groups.push(wordsGroup(input.clarity));
  groups.push(listeningGroup(input));
  return groups;
}

/** The microphone line in words: "48 kHz, one channel, phone processing off". Null when there is nothing to say. */
export function microphoneLine(report: { contextSampleRate: number; trackSampleRate: number | null; channelCount: number | null; processingOff: boolean | null } | null): string | null {
  if (!report) return null;
  const parts: string[] = [];
  const rate = report.trackSampleRate ?? (report.contextSampleRate > 0 ? report.contextSampleRate : null);
  if (rate !== null) parts.push(formatHz(rate));
  if (report.channelCount !== null) parts.push(report.channelCount === 1 ? "one channel" : `${report.channelCount} channels`);
  parts.push(report.processingOff === true ? "phone processing off" : report.processingOff === false ? "phone processing on" : "phone processing not reported");
  return parts.join(", ");
}
