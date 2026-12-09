import type { BlockReport, Engine } from "@eti/engine";

export interface ReplayResult {
  reports: BlockReport[];
  /** Seconds of audio replayed. */
  audioSeconds: number;
  /** Wall-clock seconds the replay took. */
  elapsedSeconds: number;
}

/**
 * Stream samples through an engine in fixed blocks, the way the live capture would
 * deliver them. The last block may be short. Runs as fast as the engine allows, so a
 * full service replays in seconds.
 */
export function replay(samples: Float32Array, engine: Engine, blockSize: number): ReplayResult {
  if (!Number.isInteger(blockSize) || blockSize <= 0) {
    throw new RangeError("blockSize must be a positive whole number");
  }
  const started = performance.now();
  const reports: BlockReport[] = [];
  for (let start = 0; start < samples.length; start += blockSize) {
    reports.push(engine.process(samples.subarray(start, Math.min(start + blockSize, samples.length))));
  }
  return {
    reports,
    audioSeconds: samples.length / engine.sampleRate,
    elapsedSeconds: (performance.now() - started) / 1000,
  };
}

export function formatReport(report: BlockReport): string {
  const level = Number.isFinite(report.rmsDbfs) ? report.rmsDbfs.toFixed(1) : "-inf";
  return `${report.timeSeconds.toFixed(3).padStart(9)} s  rms ${level.padStart(6)} dBFS  peak ${report.peak.toFixed(3)}`;
}
