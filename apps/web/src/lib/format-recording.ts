import type { SessionRecord } from "./recordings";

/** 83 seconds as "1:23"; an hour and more as "1:02:03". */
export function formatDuration(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n: number): string => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

/** Size of 16-bit mono audio of this many samples, in plain words. */
export function formatSize(samples: number): string {
  const bytes = samples * 2 + 44;
  if (bytes >= 1e9) return `${(bytes / 1e9).toFixed(1)} GB`;
  return `${Math.max(1, Math.round(bytes / 1e6))} MB`;
}

export function sessionSeconds(session: Pick<SessionRecord, "samples" | "sampleRate">): number {
  return session.samples / session.sampleRate;
}
