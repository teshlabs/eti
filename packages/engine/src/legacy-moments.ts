import { MOMENT_WORDS, MOMENTS, type Moment } from "@eti/ml";
import type { ServiceReport } from "./report";
import type { ServiceSnapshot } from "./service-log";

/**
 * Services saved before the rework used "sermon" and "announcements". Daniel decided all
 * talking is one moment, "Speaking", so old data is mapped on read and never rewritten:
 * a church keeps what it saved, and it opens in the new words. The same holds for "offering",
 * removed on 20 Dec 2026: its music is a praise medley while people give, so it reads as Praise.
 */
export function upgradeMoment(m: string | null): Moment | null {
  if (m === null) return null;
  if (m === "sermon" || m === "announcements") return "speaking";
  if (m === "offering") return "praise";
  return (MOMENTS as readonly string[]).includes(m) ? (m as Moment) : null;
}

export function upgradeSnapshot(snapshot: ServiceSnapshot): ServiceSnapshot {
  const tooLoudByMoment: Partial<Record<Moment, number>> = {};
  for (const [k, v] of Object.entries(snapshot.tooLoudByMoment)) {
    const m = upgradeMoment(k);
    if (m && typeof v === "number") tooLoudByMoment[m] = (tooLoudByMoment[m] ?? 0) + v;
  }
  const segments: ServiceSnapshot["segments"] = [];
  for (const s of snapshot.segments) {
    const moment = upgradeMoment(s.moment);
    const last = segments[segments.length - 1];
    // Sermon followed by notices is now one stretch of speaking.
    if (last && last.moment === moment && last.to === s.from) last.to = s.to;
    else segments.push({ ...s, moment });
  }
  return { ...snapshot, tooLoudByMoment, segments };
}

export function upgradeReport(report: ServiceReport): ServiceReport {
  const segments: ServiceReport["segments"] = [];
  for (const s of report.segments) {
    const moment = upgradeMoment(s.moment);
    const last = segments[segments.length - 1];
    if (last && last.moment === moment && moment !== null && last.to === s.from) last.to = s.to;
    else segments.push({ ...s, moment, label: moment ? MOMENT_WORDS[moment] : s.label });
  }
  return { ...report, segments };
}
