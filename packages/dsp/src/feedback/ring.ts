import { createLineWatcher, scoreLine, type LineModel } from "./lines";

/**
 * A second opinion on each ringing call, from a small model of the lines in the spectrum. A held note of a
 * synth, organ or guitar can sit as still as a ring does; the model, trained on simulated loops and on
 * real songs with no loop (training/scripts/train_ring.py), tells most of them apart. It can take a call
 * back, and it can make one of its own when a line reads as a loop for some looks in a row.
 *
 * A pitch the rise watcher has seen climbing is never held back: holding those back too cut more false
 * calls (25 songs in 400) but cost rings and warning time. As it stands, in the detector itself: real songs
 * with no loop called ringing 41 of 400, 60 without the model. On hall rooms neither the model nor this
 * choice saw: the same 164 of 166 rings, the same median 0.4 s after plain, safe loops called 9 of 280
 * against 15 without it.
 */
export interface RingModel extends LineModel {
  /** A call whose line scores under this is taken back. */
  veto: number;
  /** Looks in a row at or over `threshold` for the model to call a ring itself. */
  holdLooks: number;
  /** A call the detector has held this long stands whatever the model says: a real ring goes on until someone acts. */
  overrideSeconds: number;
}

export interface RingCall {
  frequency: number;
  levelDb: number;
}

export interface RingJudge {
  /** Feed each of the rise watcher's spectra. */
  update(power: Float64Array): void;
  /** Whether a call at this pitch, running for `ageSeconds`, stands. */
  stands(frequency: number, ageSeconds: number): boolean;
  /** The rings the model calls itself, now. */
  own(): RingCall[];
  reset(): void;
}

/** A line this close to a pitch is that pitch. */
const SAME_CENTS = 60;
/** A line's score still speaks for its pitch this long after the look. */
const FRESH_SECONDS = 1;
/** Looks come every 0.3 s; a line not scored over the threshold for longer than this starts again. */
const RUN_GAP_SECONDS = 0.45;
const FRAME_SECONDS = 0.1;

const same = (a: number, b: number): boolean => Math.abs(1200 * Math.log2(a / b)) <= SAME_CENTS;

export function createRingJudge(options: { model: RingModel; sampleRate: number; fftSize: number }): RingJudge {
  const { model } = options;
  const watcher = createLineWatcher({ sampleRate: options.sampleRate, fftSize: options.fftSize, frameIntervalSeconds: FRAME_SECONDS, lowHz: 150, highHz: 5000 });
  let now = 0;
  let scored: { at: number; frequency: number; score: number }[] = [];
  let runs: { frequency: number; looks: number; at: number; levelDb: number }[] = [];
  return {
    update(power) {
      now += FRAME_SECONDS;
      const lines = watcher.update(power);
      if (!lines) return;
      scored = scored.filter((s) => now - s.at <= FRESH_SECONDS);
      runs = runs.filter((r) => now - r.at <= RUN_GAP_SECONDS);
      const binHz = options.sampleRate / options.fftSize;
      for (const line of lines) {
        const score = scoreLine(model, line.features);
        scored.push({ at: now, frequency: line.frequency, score });
        if (score < model.threshold) continue;
        const k = Math.round(line.frequency / binHz);
        const levelDb = 10 * Math.log10((power[k] as number) + 1e-20);
        const run = runs.find((r) => r.at < now && same(r.frequency, line.frequency));
        if (run) Object.assign(run, { frequency: line.frequency, looks: run.looks + 1, at: now, levelDb });
        else runs.push({ frequency: line.frequency, looks: 1, at: now, levelDb });
      }
    },
    stands(frequency, ageSeconds) {
      if (ageSeconds >= model.overrideSeconds) return true;
      let best: number | null = null;
      for (const s of scored) if (now - s.at <= FRESH_SECONDS && same(s.frequency, frequency)) best = Math.max(best ?? 0, s.score);
      // No line there to judge by: the detector's call is all there is.
      return best === null || best >= model.veto;
    },
    own: () => runs.filter((r) => r.looks >= model.holdLooks && now - r.at <= RUN_GAP_SECONDS),
    reset() {
      watcher.reset();
      now = 0;
      scored = [];
      runs = [];
    },
  };
}
