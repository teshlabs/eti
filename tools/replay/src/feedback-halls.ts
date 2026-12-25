import type { LoopRoom } from "./feedback-bench";

/**
 * The kinds of hall churches meet in, each as a range the bench draws rooms from: how far the stage mic and
 * the phone stand from the speaker, and how long the hall rings. Reverberation figures follow the usual
 * ranges for these spaces (small treated rooms near 0.5 s, large untreated halls 2 to 3.5 s); the loop
 * model has no walls, so an open-sided hall is a short, dry one with long distances.
 */
export interface Hall {
  name: string;
  micM: readonly [number, number];
  phoneM: readonly [number, number];
  rt60: readonly [number, number];
}

export const HALLS: readonly Hall[] = [
  { name: "small room, carpeted", micM: [2.5, 4], phoneM: [5, 9], rt60: [0.4, 0.8] },
  { name: "small room, tiled", micM: [2.5, 4], phoneM: [5, 10], rt60: [1.2, 1.8] },
  { name: "medium church", micM: [3.5, 7], phoneM: [8, 18], rt60: [1.0, 1.7] },
  { name: "school hall", micM: [4, 8], phoneM: [10, 20], rt60: [1.8, 2.6] },
  { name: "large auditorium", micM: [5, 10], phoneM: [20, 40], rt60: [1.6, 2.4] },
  { name: "large bare warehouse", micM: [4, 9], phoneM: [15, 35], rt60: [2.6, 3.4] },
  { name: "open-sided hall or tent", micM: [3, 6], phoneM: [10, 30], rt60: [0.4, 0.7] },
];

/** The `index`-th room of one hall: the same numbers for the same hall and index on every run. */
export function hallRoom(hall: number, index: number): LoopRoom {
  const h = HALLS[hall] as Hall;
  let s = 7919 * (hall + 1) + 104729 * (index + 1);
  const rnd = (): number => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
  const draw = ([lo, hi]: readonly [number, number]): number => lo + (hi - lo) * rnd();
  rnd();
  return { speakerToMicM: draw(h.micM), speakerToPhoneM: draw(h.phoneM), rt60Seconds: draw(h.rt60), seed: 2000 + 100 * hall + index };
}
