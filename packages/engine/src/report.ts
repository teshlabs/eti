import { getProblem } from "@eti/knowledge";
import { MOMENT_WORDS, type Moment } from "@eti/ml";
import type { LogEntry } from "./decide";
import { BUCKET_SECONDS, rangeFor, type ServiceSnapshot } from "./service-log";

/**
 * The after-service report, built only from what the service log measured. Nothing here is
 * guessed: a level the phone could not measure is shown as missing, a fix whose result was never
 * checked says so, and the list for next Sunday comes from rules that name the numbers behind them.
 */

export interface ReportStat {
  label: string;
  value: string;
}

export interface ReportFix {
  /** Service seconds when the volunteer made the change. */
  t: number;
  what: string;
  result: "Helped" | "No change" | "Worse" | "Not checked" | "Couldn't tell" | "Put back";
}

export interface ReportSegment {
  moment: Moment | null;
  label: string;
  from: number;
  to: number;
  range: { low: number; high: number } | null;
}

export interface ServiceReport {
  startedAt: number;
  durationSeconds: number;
  /** False when the phone was never calibrated, so no dB figures are shown. */
  calibrated: boolean;
  headline: string;
  summary: string;
  stats: ReportStat[];
  /** At most about 90 points for the chart: [seconds, dB]. */
  series: Array<[number, number]>;
  segments: ReportSegment[];
  loudest: { t: number; db: number } | null;
  loudestSentence: string;
  fixes: ReportFix[];
  rings: Array<{ t: number; hz: number | null }>;
  nextSunday: string[];
  ears: { fraction: number; word: string; sentence: string };
  /** Share of measured time inside the good range, 0 to 1, or null when nothing was measured. */
  inRangeShare: number | null;
}

const MAX_POINTS = 90;
const NEXT_LIMIT = 5;

export function formatDuration(seconds: number): string {
  const total = Math.max(0, Math.round(seconds / 60));
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}

export function formatClock(seconds: number): string {
  const total = Math.max(0, Math.round(seconds / 60));
  const h = Math.floor(total / 60);
  return h === 0 ? `${total} min` : `${h} h ${String(total % 60).padStart(2, "0")}`;
}

const kHz = (hz: number): string => `${(hz / 1000).toFixed(hz >= 10000 ? 0 : 1).replace(/\.0$/, "")} kHz`;
const hzWord = (hz: number): string => (hz >= 1000 ? kHz(hz) : `${Math.round(hz)} Hz`);

function earsFor(dose: number): ServiceReport["ears"] {
  const pct = Math.round(dose * 100);
  if (dose < 0.7) return { fraction: dose, word: "Safe", sentence: `Ears used ${pct}% of a safe day. Safe.` };
  if (dose < 1) return { fraction: dose, word: "Getting close", sentence: `Ears used ${pct}% of a safe day. Getting close to the limit.` };
  return { fraction: dose, word: "Over the limit", sentence: `Ears used ${pct}% of a safe day. That is over the limit.` };
}

/** Pair each "I did it" with the result that followed for the same problem. */
function fixesOf(entries: readonly LogEntry[]): ReportFix[] {
  const out: ReportFix[] = [];
  const open = new Map<string, ReportFix>();
  for (const e of entries) {
    if (e.kind === "done") {
      const fix: ReportFix = { t: e.timeSeconds, what: e.text, result: "Not checked" };
      out.push(fix);
      open.set(e.problemId, fix);
    } else if (e.kind === "result") {
      const fix = open.get(e.problemId);
      if (fix) {
        fix.result = e.result === "helped" ? "Helped" : e.result === "worse" ? "Worse" : e.result === "unclear" ? "Couldn't tell" : "No change";
        if (e.result !== "worse") open.delete(e.problemId);
      }
    } else if (e.kind === "undone") {
      const fix = open.get(e.problemId);
      if (fix) {
        fix.result = "Put back";
        open.delete(e.problemId);
      }
    }
  }
  return out;
}

/** What to carry into next Sunday for the problems that kept coming back. A rule only when the words fit the problem. */
const CARRY: Record<string, (seconds: number, share: number) => string> = {
  "low-end-too-heavy": (_s, share) => `Start the subs a little lower. The low end ran heavy ${share >= 0.5 ? "most of the service" : "for part of the service"}.`,
  "low-end-too-light": () => "Start the subs a little higher. The low end was thin.",
  "lowmid-buildup": () => "Start with a little less low-middle on the main EQ. It built up and made the sound muddy.",
  "lead-vocal-buried": () => "Start the lead vocal a little higher. It was lost under the band.",
  "too-loud-for-moment": () => "Bring the master down a little at the start, or ask the band to play softer. The room was loud.",
  "too-quiet-for-moment": () => "Start the master a little higher. The room was quiet for what was happening.",
  "ear-exposure-high": () => "Plan for lower levels early. The room used a lot of the ears' safe day.",
};

/** Whole-service rules: what the numbers say regardless of which problems the app raised. */
function carryOver(snapshot: ServiceSnapshot, fixes: ReportFix[], inRange: number | null): string[] {
  const out: string[] = [];

  // A ring that came back is the most useful thing to remember: keep that pitch down from the start.
  if (snapshot.rings.length > 0) {
    const known = snapshot.rings.filter((r): r is { t: number; hz: number } => r.hz !== null);
    if (known.length > 0) {
      const sorted = [...known].sort((a, b) => a.hz - b.hz);
      // Group pitches within a third of an octave; the biggest group is the one that kept coming back.
      const groups: Array<{ hz: number; n: number }> = [];
      for (const r of sorted) {
        const g = groups.find((x) => Math.abs(Math.log2(r.hz / x.hz)) <= 1 / 3);
        if (g) g.n += 1;
        else groups.push({ hz: r.hz, n: 1 });
      }
      const top = groups.sort((a, b) => b.n - a.n)[0] as { hz: number; n: number };
      out.push(`Something rang${top.n > 1 ? ` ${top.n} times` : ""} near ${hzWord(top.hz)}. Keep that band down on the mic that rang${top.n > 1 ? "" : ", and check it early"}.`);
    } else out.push(`Feedback rang ${snapshot.rings.length === 1 ? "once" : `${snapshot.rings.length} times`}. Check the mics early next Sunday.`);
  }

  const duration = Math.max(1, snapshot.durationSeconds);
  const ranked = Object.entries(snapshot.problemSeconds)
    .map(([id, seconds]) => ({ id, seconds, share: seconds / duration }))
    .filter((p) => p.seconds >= 60 || p.share >= 0.15)
    .sort((a, b) => b.seconds - a.seconds);
  for (const p of ranked) {
    if (out.length >= NEXT_LIMIT) break;
    if (p.id === "feedback-active" || p.id === "feedback-building") continue;
    const rule = CARRY[p.id];
    if (rule) out.push(rule(p.seconds, p.share));
    else {
      const symptom = getProblem(p.id)?.words.symptom;
      if (symptom) out.push(`${symptom} for about ${formatDuration(p.seconds)}. Check it early next Sunday.`);
    }
  }

  // A moment that was loud for a long stretch gets its own line, since the fix is often the band, not the desk.
  const worst = (Object.entries(snapshot.tooLoudByMoment) as Array<[Moment, number]>).sort((a, b) => b[1] - a[1])[0];
  if (worst && worst[1] >= 120 && !ranked.some((p) => p.id === "too-loud-for-moment")) {
    out.push(`It ran loud in ${MOMENT_WORDS[worst[0]].toLowerCase()}. Ask the band to play softer there, or bring the master down.`);
  }

  const failed = fixes.filter((f) => f.result === "No change" || f.result === "Worse");
  if (failed.length > 0 && out.length < NEXT_LIMIT) out.push(`${failed.length === 1 ? "One change" : `${failed.length} changes`} did not help: "${failed[0]?.what}" Ask someone who knows this desk to look at it.`);

  if (out.length === 0 && inRange !== null && inRange >= 0.75) out.push("Nothing to change. Keep this Sunday's settings as the starting point.");
  return out.slice(0, NEXT_LIMIT);
}

export function buildReport(snapshot: ServiceSnapshot): ServiceReport {
  const calibrated = snapshot.measuredSeconds > 0;
  const inRangeShare = calibrated ? snapshot.inRangeSeconds / snapshot.measuredSeconds : null;
  const fixes = fixesOf(snapshot.fixes);
  const helped = fixes.filter((f) => f.result === "Helped").length;

  // Merge buckets that share a start (a restart can open the same one twice), then thin to a drawable line.
  const merged = new Map<number, { sum: number; n: number; max: number }>();
  for (const [start, avg, max] of snapshot.level) {
    const cur = merged.get(start) ?? { sum: 0, n: 0, max: -Infinity };
    cur.sum += avg;
    cur.n += 1;
    cur.max = Math.max(cur.max, max);
    merged.set(start, cur);
  }
  const buckets = [...merged.entries()].sort((a, b) => a[0] - b[0]);
  const step = Math.max(1, Math.ceil(buckets.length / MAX_POINTS));
  const series: Array<[number, number]> = [];
  for (let i = 0; i < buckets.length; i += step) {
    const group = buckets.slice(i, i + step);
    // The loudest in each group, so a short peak is never smoothed away.
    series.push([(group[0] as [number, unknown])[0] + BUCKET_SECONDS / 2, Math.max(...group.map(([, b]) => b.max))]);
  }

  const segments: ReportSegment[] = snapshot.segments
    .filter((s) => s.to > s.from)
    .map((s) => ({ moment: s.moment, label: s.moment ? MOMENT_WORDS[s.moment] : "Not sure", from: s.from, to: s.to, range: rangeFor(s.moment) }));

  const loudest = snapshot.loudest;
  const loudestSentence =
    loudest === null
      ? "The phone was not calibrated, so levels in dB are not shown."
      : `Loudest at ${formatClock(loudest.t)}: ${Math.round(loudest.db)} dB.${snapshot.overCeilingSeconds >= 30 ? ` Over 95 dB for about ${formatDuration(snapshot.overCeilingSeconds)}.` : ""}`;

  const tooLoudShare = calibrated ? snapshot.tooLoudSeconds / snapshot.measuredSeconds : 0;
  const tooQuietShare = calibrated ? snapshot.tooQuietSeconds / snapshot.measuredSeconds : 0;
  let headline = "A mixed service";
  if (!calibrated) headline = "Service report";
  else if (tooLoudShare > 0.25) headline = "A loud service";
  else if (tooQuietShare > 0.25) headline = "A quiet service";
  else if ((inRangeShare ?? 0) >= 0.75 && snapshot.rings.length <= 2) headline = "A good service";

  const next = carryOver(snapshot, fixes, inRangeShare);
  const summary = !calibrated
    ? "This phone was not calibrated, so Etí counted fixes and rings but could not judge the level."
    : `The sound was in the good range ${Math.round((inRangeShare ?? 0) * 100)}% of the time.${next.length > 0 ? ` ${next.length === 1 ? "One thing" : `${next.length} things`} to plan for next Sunday.` : " Nothing to plan for next Sunday."}`;

  const stats: ReportStat[] = [
    { label: "In the good range", value: inRangeShare === null ? "--" : `${Math.round(inRangeShare * 100)}%` },
    { label: "Loudest", value: loudest === null ? "--" : `${Math.round(loudest.db)} dB` },
    { label: "Fixes that helped", value: fixes.length === 0 ? "None" : `${helped} of ${fixes.length}` },
    { label: "Feedback rang", value: snapshot.rings.length === 0 ? "Never" : snapshot.rings.length === 1 ? "Once" : `${snapshot.rings.length} times` },
  ];

  return {
    startedAt: snapshot.startedAt,
    durationSeconds: snapshot.durationSeconds,
    calibrated,
    headline,
    summary,
    stats,
    series,
    segments,
    loudest,
    loudestSentence,
    fixes,
    rings: snapshot.rings,
    nextSunday: next,
    ears: earsFor(snapshot.dose),
    inRangeShare,
  };
}
