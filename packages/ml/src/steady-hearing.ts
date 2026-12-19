import type { Activity } from "./activity";
import { instrumentNode, pathTo, type Depth, type FamilyId, type InstrumentDetection, type InstrumentFrame } from "./instruments";

/**
 * What the Hearing panel shows, held steady. The recogniser gives a fresh view every half second from
 * about a second of sound, and a part that is playing drops out of single views all the time (a rest,
 * a quiet bar, a drum fill covering the keys). Shown raw, the list jumped every couple of seconds and a
 * single quiet view blanked it to "Room noise" (Daniel, 19 Dec 2026).
 *
 * Sound event detection research gets stable lists the same way: a part has to be heard in most of
 * the recent views before it shows, and has to be gone for a while before it leaves (separate on and
 * off rules, as hysteresis thresholding does), and the confidence shown is an average over seconds,
 * not one view. Parts that are related (Keys and Piano, which the reader moves between as its
 * evidence deepens) share one row, so a change of depth is a change of name, not a row leaving and
 * another arriving. The order changes only when one part is clearly ahead of the one above it.
 *
 * Pure: no timers, no browser. The app feeds it each recogniser frame; tests feed it made-up ones.
 */

export interface SteadyHearingOptions {
  /** Seconds of recent views a part is judged over before it shows. Default 3. */
  showWindowSeconds?: number;
  /** Views within that window that must name the part. Default 4 (of about 6). */
  showHits?: number;
  /** Seconds of recent views a shown part is judged over before it leaves. Default 8. */
  keepWindowSeconds?: number;
  /** A shown part leaves when no more than this many views in that window named it. Default 1. */
  keepHits?: number;
  /** Averaging time for the confidence shown. Default 3. */
  smoothingSeconds?: number;
  /** How far ahead a part must be, on its slow average, to move above the one over it. Default 0.15. */
  reorderMargin?: number;
  /** Averaging time for the order. Longer than the shown confidence, so the order settles. Default 15. */
  orderSmoothingSeconds?: number;
  /** Seconds a quieter kind of sound (room noise, silence) must last before the panel says so. Default 4. */
  quietAfterSeconds?: number;
  /** Seconds music or speech must last before the panel says so. Default 1. */
  soundAfterSeconds?: number;
  /** Seconds a "not sure" family stays listed after it was last heard. Default 3. */
  unsureHoldSeconds?: number;
}

interface Slot {
  id: string;
  depth: Depth;
  hits: number[];
  lastSeen: number;
  score: number;
  /** The same average over a longer time, which sets the order. */
  slow: number;
  levelDb: number | null;
  calibrated: boolean;
  shown: boolean;
}

export interface SteadyHearing {
  update(frame: InstrumentFrame): InstrumentFrame;
  reset(): void;
}

const QUIET: ReadonlySet<Activity> = new Set(["room-noise", "silence"]);

/** True when one id is the other or sits above or below it in the hierarchy. */
function related(a: string, b: string): boolean {
  return a === b || pathTo(a).some((n) => n.id === b) || pathTo(b).some((n) => n.id === a);
}

export function createSteadyHearing(options: SteadyHearingOptions = {}): SteadyHearing {
  const showWindow = options.showWindowSeconds ?? 3;
  const showHits = options.showHits ?? 4;
  const keepWindow = options.keepWindowSeconds ?? 8;
  const keepHits = options.keepHits ?? 1;
  const smoothing = options.smoothingSeconds ?? 3;
  const margin = options.reorderMargin ?? 0.15;
  const orderSmoothing = options.orderSmoothingSeconds ?? 15;
  const quietAfter = options.quietAfterSeconds ?? 4;
  const soundAfter = options.soundAfterSeconds ?? 1;
  const unsureHold = options.unsureHoldSeconds ?? 3;

  let slots: Slot[] = [];
  let order: string[] = [];
  let last: number | null = null;
  let shownHeard: Activity | undefined;
  let candidateHeard: Activity | undefined;
  let candidateSince = 0;
  let lastSound: Activity = "music";
  const unsureSeen = new Map<FamilyId, number>();

  function steadyHeard(heard: Activity | undefined, t: number): Activity | undefined {
    if (heard === undefined) return shownHeard;
    if (!QUIET.has(heard)) lastSound = heard;
    if (shownHeard === undefined) {
      shownHeard = heard;
      candidateHeard = heard;
      candidateSince = t;
      return shownHeard;
    }
    if (heard !== candidateHeard) {
      candidateHeard = heard;
      candidateSince = t;
    }
    if (candidateHeard !== shownHeard) {
      // Going quiet is slow to believe, because a rest between phrases is not the end of the music;
      // music or speech starting is quick, because it is rarely a mistake.
      const need = QUIET.has(candidateHeard as Activity) ? quietAfter : soundAfter;
      if (t - candidateSince >= need) shownHeard = candidateHeard;
    }
    return shownHeard;
  }

  return {
    update(frame) {
      const t = frame.timeSeconds;
      const dt = last === null ? 0 : Math.max(0, t - last);
      last = t;
      if (frame.unknown) return frame;
      const alpha = dt > 0 ? 1 - Math.exp(-dt / smoothing) : 1;
      const slowAlpha = dt > 0 ? 1 - Math.exp(-dt / orderSmoothing) : 1;

      const seenNow = new Set<Slot>();
      for (const d of frame.playing) {
        let slot = slots.find((s) => !seenNow.has(s) && related(s.id, d.id));
        if (!slot) {
          slot = { id: d.id, depth: d.depth, hits: [], lastSeen: t, score: 0, slow: 0, levelDb: d.levelDb, calibrated: d.calibrated, shown: false };
          slots.push(slot);
        }
        // A related name takes over the row at once: the reader already held the deeper name back
        // until its evidence lasted, so this is a better name for the same part, not a new part.
        if (slot.id !== d.id) {
          order = order.map((id) => (id === slot.id ? d.id : id));
          slot.id = d.id;
          slot.depth = d.depth;
        }
        slot.hits.push(t);
        slot.lastSeen = t;
        slot.score += alpha * (d.confidence - slot.score);
        slot.slow += slowAlpha * (d.confidence - slot.slow);
        slot.levelDb = d.levelDb;
        slot.calibrated = d.calibrated;
        seenNow.add(slot);
      }
      for (const slot of slots) {
        if (!seenNow.has(slot)) {
          slot.score += alpha * (0 - slot.score);
          slot.slow += slowAlpha * (0 - slot.slow);
        }
        slot.hits = slot.hits.filter((h) => t - h <= keepWindow);
        if (!slot.shown && slot.hits.filter((h) => t - h <= showWindow).length >= showHits) slot.shown = true;
      }
      // A shown part leaves only when it has hardly been named for several seconds, so a part named in
      // under half the views (a quiet choir, keys under a band) stays, while one that stopped goes.
      // A part that never showed is forgotten as soon as it falls out of the show window.
      slots = slots.filter((s) => (s.shown ? s.hits.length > keepHits : t - s.lastSeen <= showWindow));

      const shown = slots.filter((s) => s.shown);
      // Keep the last order; newcomers go below the parts already showing.
      order = order.filter((id) => shown.some((s) => s.id === id));
      for (const s of shown) if (!order.includes(s.id)) order.push(s.id);
      const scoreOf = (id: string): number => shown.find((s) => s.id === id)?.slow ?? 0;
      // One pass of neighbour swaps: a part moves up only when clearly ahead, so near-ties do not trade places.
      for (let i = 1; i < order.length; i++) {
        const above = order[i - 1] as string;
        const here = order[i] as string;
        if (scoreOf(here) > scoreOf(above) + margin) {
          order[i - 1] = here;
          order[i] = above;
        }
      }

      const playing: InstrumentDetection[] = order.map((id) => {
        const s = shown.find((x) => x.id === id) as Slot;
        return { id: s.id, depth: s.depth, confidence: Math.min(1, Math.max(0, s.score)), levelDb: s.levelDb, calibrated: s.calibrated };
      });

      for (const f of frame.unsure) unsureSeen.set(f, t);
      for (const [f, at] of unsureSeen) if (t - at > unsureHold) unsureSeen.delete(f);
      const unsure = [...unsureSeen.keys()].filter((f) => !playing.some((d) => instrumentNode(d.id)?.family === f));

      const heard = steadyHeard(frame.heard, t);
      // A held quiet reading hides the list on purpose; while the list is still showing parts, the
      // panel keeps showing them rather than saying "Room noise" over them.
      const out: InstrumentFrame = { timeSeconds: t, playing, unsure, unknown: false };
      if (heard !== undefined) out.heard = QUIET.has(heard) && playing.length > 0 ? lastSound : heard;
      return out;
    },
    reset() {
      slots = [];
      order = [];
      last = null;
      shownHeard = undefined;
      candidateHeard = undefined;
      candidateSince = 0;
      lastSound = "music";
      unsureSeen.clear();
    },
  };
}
