import { INSTRUMENT_NODES, pathTo, type InstrumentFrame } from "@eti/ml";

/**
 * Steadies instrument presence. One half-second view flickers (a quiet bar of a keyboard
 * part, a rest between drum hits), so a row would jump between "Not playing" and "Not
 * sure". Scores are smoothed over a few seconds and the line for "playing" is higher to
 * start than to stop, so a part that is playing stays marked through its quiet bars.
 */

/**
 * Round 3: the tracker follows the church instrument entries (packages/ml/src/instruments.ts), not
 * the 13 interim groups. A claim on an entry is a claim on every entry above it, so "Hi-hat" keeps
 * "Drum kit" and "Drums" playing too, and the engine can ask at whichever depth it needs.
 */
export interface InstrumentState {
  /** An entry id from the instrument hierarchy, such as "lead-vocal", "keys" or "talking-drum". */
  id: string;
  /** Smoothed confidence, 0 to 1. */
  score: number;
  /** True, false, or null when the instrument cannot be recognised at all yet. */
  present: boolean | null;
}

export interface InstrumentTracker {
  update(timeSeconds: number, frame: InstrumentFrame): InstrumentState[];
  state(): InstrumentState[];
  reset(): void;
}

export interface InstrumentTrackerOptions {
  /** Smoothing time in seconds. Default 4. */
  smoothingSeconds?: number;
  /** Smoothed score to start counting as playing. Default 0.18. */
  startAt?: number;
  /** Smoothed score to stop counting as playing. Default 0.1. */
  stopAt?: number;
}

export function createInstrumentTracker(options: InstrumentTrackerOptions = {}): InstrumentTracker {
  const smoothing = options.smoothingSeconds ?? 4;
  const startAt = options.startAt ?? 0.18;
  const stopAt = options.stopAt ?? 0.1;
  const scores = new Map<string, number>();
  const playing = new Map<string, boolean>();
  let unknown = false;
  let last: number | null = null;

  function snapshot(): InstrumentState[] {
    return INSTRUMENT_NODES.map((n) => ({
      id: n.id,
      score: scores.get(n.id) ?? 0,
      present: unknown ? null : last === null ? false : (playing.get(n.id) ?? false),
    }));
  }

  return {
    update(timeSeconds, frame) {
      unknown = frame.unknown;
      if (unknown) return snapshot();
      const dt = last === null ? Infinity : Math.max(0, timeSeconds - last);
      const alpha = Number.isFinite(dt) ? 1 - Math.exp(-dt / smoothing) : 1;
      const now = new Map<string, number>();
      for (const d of frame.playing) for (const n of pathTo(d.id)) now.set(n.id, Math.max(now.get(n.id) ?? 0, d.confidence));
      for (const { id } of INSTRUMENT_NODES) {
        const next = (scores.get(id) ?? 0) + alpha * ((now.get(id) ?? 0) - (scores.get(id) ?? 0));
        scores.set(id, next);
        const was = playing.get(id) ?? false;
        playing.set(id, was ? next >= stopAt : next >= startAt);
      }
      last = timeSeconds;
      return snapshot();
    },
    state: snapshot,
    reset() {
      scores.clear();
      playing.clear();
      unknown = false;
      last = null;
    },
  };
}
