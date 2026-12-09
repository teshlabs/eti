import { INSTRUMENTS, type Instrument, type InstrumentReading } from "@eti/ml";

/**
 * Steadies instrument presence. One half-second view flickers (a quiet bar of a keyboard
 * part, a rest between drum hits), so a row would jump between "Not playing" and "Not
 * sure". Scores are smoothed over a few seconds and the line for "playing" is higher to
 * start than to stop, so a part that is playing stays marked through its quiet bars.
 */

export interface InstrumentState {
  id: Instrument;
  /** Smoothed class score, 0 to 1. */
  score: number;
  /** True, false, or null when the instrument cannot be recognised at all yet. */
  present: boolean | null;
}

export interface InstrumentTracker {
  update(timeSeconds: number, readings: readonly InstrumentReading[]): InstrumentState[];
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
  const scores = new Map<Instrument, number>();
  const playing = new Map<Instrument, boolean>();
  const unknown = new Set<Instrument>();
  let last: number | null = null;

  function snapshot(): InstrumentState[] {
    return INSTRUMENTS.map((id) => ({
      id,
      score: scores.get(id) ?? 0,
      present: unknown.has(id) ? null : last === null ? false : (playing.get(id) ?? false),
    }));
  }

  return {
    update(timeSeconds, readings) {
      const dt = last === null ? Infinity : Math.max(0, timeSeconds - last);
      const alpha = Number.isFinite(dt) ? 1 - Math.exp(-dt / smoothing) : 1;
      for (const r of readings) {
        if (r.present === null) {
          unknown.add(r.id);
          continue;
        }
        unknown.delete(r.id);
        const next = (scores.get(r.id) ?? 0) + alpha * (r.score - (scores.get(r.id) ?? 0));
        scores.set(r.id, next);
        const was = playing.get(r.id) ?? false;
        playing.set(r.id, was ? next >= stopAt : next >= startAt);
      }
      last = timeSeconds;
      return snapshot();
    },
    state: snapshot,
    reset() {
      scores.clear();
      playing.clear();
      unknown.clear();
      last = null;
    },
  };
}
