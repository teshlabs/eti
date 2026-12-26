import RING_MODEL from "../../../packages/dsp/src/feedback/ring-model.json";
import { createAnalysisPipeline, type AnalysisFrame } from "@eti/engine";

/**
 * Run the full analysis pipeline over a recording, as the phone would, and summarise
 * what it concluded. This is the regression check for the feedback tracker and the
 * listen guard: a service must never raise a false ring, and a deliberate ring must be caught.
 */

// The app posts a frame ten times a second.
const FRAME_SECONDS = 0.1;

export interface RingEpisode {
  startSeconds: number;
  endSeconds: number;
  /** Frequency of the loudest tone reported during the episode, Hz. */
  frequency: number;
}

export interface GuardEpisode {
  issue: string;
  startSeconds: number;
  endSeconds: number;
}

export interface AnalysisSummary {
  audioSeconds: number;
  elapsedSeconds: number;
  frames: number;
  rings: RingEpisode[];
  guardEpisodes: GuardEpisode[];
  /** Fraction of frames whose confidence was below 0.5, the level below which no advice is given. */
  lowConfidenceShare: number;
  /** Loudest A-weighted slow level seen, dBFS. */
  maxALevelDbfs: number;
}

export function analyse(samples: Float32Array, sampleRate: number): AnalysisSummary {
  const pipeline = createAnalysisPipeline({ sampleRate, ringModel: RING_MODEL });
  const blockSize = Math.max(1, Math.round(sampleRate * FRAME_SECONDS));
  const started = performance.now();

  const rings: RingEpisode[] = [];
  let ring: (RingEpisode & { peakLevel: number }) | null = null;
  const open = new Map<string, GuardEpisode>();
  const guardEpisodes: GuardEpisode[] = [];
  let frames = 0;
  let lowConfidence = 0;
  let maxA = Number.NEGATIVE_INFINITY;

  const closeRing = (): void => {
    if (ring) rings.push({ startSeconds: ring.startSeconds, endSeconds: ring.endSeconds, frequency: ring.frequency });
    ring = null;
  };

  for (let start = 0; start < samples.length; start += blockSize) {
    pipeline.push(samples.subarray(start, Math.min(start + blockSize, samples.length)));
    const frame: AnalysisFrame = pipeline.frame();
    frames++;
    const t = frame.timeSeconds;
    if (frame.guard.confidence < 0.5) lowConfidence++;
    if (frame.level.aSlowDbfs > maxA) maxA = frame.level.aSlowDbfs;

    if (frame.feedback.status === "ringing") {
      const top = frame.feedback.tones[0];
      if (ring === null) ring = { startSeconds: t, endSeconds: t, frequency: top?.frequency ?? 0, peakLevel: top?.levelDb ?? Number.NEGATIVE_INFINITY };
      ring.endSeconds = t;
      if (top && top.levelDb > ring.peakLevel) {
        ring.peakLevel = top.levelDb;
        ring.frequency = top.frequency;
      }
    } else closeRing();

    const now = new Set<string>(frame.guard.issues);
    for (const issue of now) {
      const existing = open.get(issue);
      if (existing) existing.endSeconds = t;
      else open.set(issue, { issue, startSeconds: t, endSeconds: t });
    }
    for (const [issue, episode] of open) {
      if (!now.has(issue)) {
        guardEpisodes.push(episode);
        open.delete(issue);
      }
    }
  }
  closeRing();
  guardEpisodes.push(...open.values());

  return {
    audioSeconds: samples.length / sampleRate,
    elapsedSeconds: (performance.now() - started) / 1000,
    frames,
    rings,
    guardEpisodes: guardEpisodes.sort((a, b) => a.startSeconds - b.startSeconds),
    lowConfidenceShare: frames === 0 ? 0 : lowConfidence / frames,
    maxALevelDbfs: maxA,
  };
}

function clock(seconds: number): string {
  const m = Math.floor(seconds / 60);
  return `${m}:${(seconds - m * 60).toFixed(1).padStart(4, "0")}`;
}

export function formatSummary(summary: AnalysisSummary): string {
  const lines: string[] = [];
  const factor = summary.elapsedSeconds > 0 ? Math.round(summary.audioSeconds / summary.elapsedSeconds) : 0;
  lines.push(`${summary.audioSeconds.toFixed(1)} s of audio, ${summary.frames} frames, replayed in ${summary.elapsedSeconds.toFixed(2)} s (${factor}x real time)`);
  lines.push(`Ringing episodes: ${summary.rings.length}`);
  for (const r of summary.rings) lines.push(`  ${clock(r.startSeconds)} to ${clock(r.endSeconds)} at ${Math.round(r.frequency)} Hz`);
  lines.push(`Guard problems: ${summary.guardEpisodes.length}`);
  for (const g of summary.guardEpisodes) lines.push(`  ${g.issue}: ${clock(g.startSeconds)} to ${clock(g.endSeconds)}`);
  lines.push(`Low confidence for ${(summary.lowConfidenceShare * 100).toFixed(1)}% of the time`);
  lines.push(`Loudest A-weighted level: ${summary.maxALevelDbfs.toFixed(1)} dBFS`);
  return lines.join("\n");
}
