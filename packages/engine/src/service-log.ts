import type { Moment } from "@eti/ml";
import type { LogEntry } from "./decide";
import { MOMENT_LOUDNESS, SAFETY_CEILING_DB, loudnessForMoment } from "./targets";

/**
 * Everything the after-service report is made from, collected while the service runs. It keeps
 * small running totals and a coarse level line, not raw audio and not every frame, so a three-hour
 * service stays a few kilobytes. The snapshot is plain JSON: it is saved to the phone every few
 * seconds, so a crash or a restart loses at most the last few seconds and the service carries on.
 */

export interface ServiceInput {
  /** Engine seconds, from the analysis frame. */
  t: number;
  /** A-weighted level in dB SPL, or null when the phone is not calibrated or there is no sound. */
  splA: number | null;
  moment: Moment | null;
  /** The feedback detector says a tone is ringing now. */
  ringing: boolean;
  ringHz: number | null;
  /** Share of the day's hearing limit used so far. */
  dose: number;
  /** Problems the decision layer is holding right now. */
  activeProblems: readonly string[];
}

export interface ServiceSegment {
  moment: Moment | null;
  from: number;
  to: number;
}

export interface ServiceSnapshot {
  version: 1;
  /** When the service started, in milliseconds since 1970. */
  startedAt: number;
  /** Service seconds so far. Carries on across an engine restart. */
  durationSeconds: number;
  /** Seconds a calibrated level was available. */
  measuredSeconds: number;
  inRangeSeconds: number;
  tooLoudSeconds: number;
  tooQuietSeconds: number;
  overCeilingSeconds: number;
  /** Seconds too loud, by the moment it happened in. */
  tooLoudByMoment: Partial<Record<Moment, number>>;
  /** Coarse level line: one entry per five-second bucket, [start, average dB, loudest dB]. */
  level: Array<[number, number, number]>;
  loudest: { t: number; db: number } | null;
  segments: ServiceSegment[];
  rings: Array<{ t: number; hz: number | null }>;
  /** Seconds each problem was being held. */
  problemSeconds: Record<string, number>;
  fixes: LogEntry[];
  dose: number;
  restarts: number;
}

export const BUCKET_SECONDS = 5;
/** Two rings closer than this are one episode, so a single howl is not counted ten times. */
const RING_GAP_SECONDS = 10;

export function emptySnapshot(startedAt: number): ServiceSnapshot {
  return {
    version: 1,
    startedAt,
    durationSeconds: 0,
    measuredSeconds: 0,
    inRangeSeconds: 0,
    tooLoudSeconds: 0,
    tooQuietSeconds: 0,
    overCeilingSeconds: 0,
    tooLoudByMoment: {},
    level: [],
    loudest: null,
    segments: [],
    rings: [],
    problemSeconds: {},
    fixes: [],
    dose: 0,
    restarts: 0,
  };
}

export interface ServiceLog {
  /** Add the newest reading. Readings closer than a second apart are folded into one. */
  push(input: ServiceInput): void;
  /** Copy in the decision layer's log. Safe to call every second with the full log. */
  syncFixes(entries: readonly LogEntry[]): void;
  /** The engine was restarted: its clock starts again at zero, the service's does not. */
  restarted(): void;
  snapshot(): ServiceSnapshot;
  /** Carry on from a saved snapshot. */
  restore(snapshot: ServiceSnapshot): void;
}

export function createServiceLog(startedAt: number): ServiceLog {
  let s = emptySnapshot(startedAt);
  // Service time is engine time plus this, so a restart does not send the clock back.
  let base = 0;
  let lastEngineT: number | null = null;
  let copied = 0;
  let bucket: { index: number; sum: number; n: number; max: number } | null = null;

  function flush(): void {
    if (bucket && bucket.n > 0) s.level.push([bucket.index * BUCKET_SECONDS, bucket.sum / bucket.n, bucket.max]);
    bucket = null;
  }

  return {
    push(input) {
      if (lastEngineT !== null && input.t - lastEngineT < 1) return;
      const dt = lastEngineT === null ? 1 : Math.min(2, input.t - lastEngineT);
      lastEngineT = input.t;
      const t = input.t + base;
      s.durationSeconds = Math.max(s.durationSeconds, t);
      s.dose = Math.max(s.dose, input.dose);

      const last = s.segments[s.segments.length - 1];
      if (last && last.moment === input.moment) last.to = t;
      else s.segments.push({ moment: input.moment, from: last ? last.to : t, to: t });

      if (input.splA !== null && Number.isFinite(input.splA)) {
        s.measuredSeconds += dt;
        const verdict = loudnessForMoment(input.moment, input.splA);
        if (verdict === "too-loud") {
          s.tooLoudSeconds += dt;
          if (input.moment) s.tooLoudByMoment[input.moment] = (s.tooLoudByMoment[input.moment] ?? 0) + dt;
        } else if (verdict === "too-quiet") s.tooQuietSeconds += dt;
        else s.inRangeSeconds += dt;
        if (input.splA >= SAFETY_CEILING_DB) s.overCeilingSeconds += dt;
        if (s.loudest === null || input.splA > s.loudest.db) s.loudest = { t, db: input.splA };

        const index = Math.floor(t / BUCKET_SECONDS);
        if (bucket && bucket.index !== index) flush();
        bucket ??= { index, sum: 0, n: 0, max: -Infinity };
        bucket.sum += input.splA;
        bucket.n += 1;
        bucket.max = Math.max(bucket.max, input.splA);
      }

      if (input.ringing) {
        const lastRing = s.rings[s.rings.length - 1];
        if (!lastRing || t - lastRing.t > RING_GAP_SECONDS) s.rings.push({ t, hz: input.ringHz });
        else lastRing.t = t;
      }
      for (const id of input.activeProblems) s.problemSeconds[id] = (s.problemSeconds[id] ?? 0) + dt;
    },
    syncFixes(entries) {
      for (; copied < entries.length; copied++) {
        const e = entries[copied] as LogEntry;
        s.fixes.push({ ...e, timeSeconds: e.timeSeconds + base });
      }
    },
    restarted() {
      flush();
      base = s.durationSeconds + 1;
      lastEngineT = null;
      copied = 0;
      s.restarts += 1;
    },
    snapshot() {
      // The open bucket is included without closing it, so a snapshot never changes what comes next.
      const level = bucket && bucket.n > 0 ? [...s.level, [bucket.index * BUCKET_SECONDS, bucket.sum / bucket.n, bucket.max] as [number, number, number]] : [...s.level];
      return JSON.parse(JSON.stringify({ ...s, level })) as ServiceSnapshot;
    },
    restore(snapshot) {
      s = JSON.parse(JSON.stringify(snapshot)) as ServiceSnapshot;
      base = s.durationSeconds + 1;
      lastEngineT = null;
      copied = 0;
      bucket = null;
      s.restarts += 1;
    },
  };
}

/** The good range for a moment, for drawing the band on the chart. Null for a moment with no range. */
export function rangeFor(moment: Moment | null): { low: number; high: number } | null {
  return moment === null ? null : MOMENT_LOUDNESS[moment];
}
