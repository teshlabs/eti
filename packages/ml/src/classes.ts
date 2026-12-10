import names from "./yamnet-classes.json";

/** The 521 AudioSet classes YAMNet scores, in the model's output order. */
export const YAMNET_CLASSES: readonly string[] = names;

const index = new Map<string, number>(YAMNET_CLASSES.map((name, i) => [name, i]));

export function classIndex(name: string): number {
  const i = index.get(name);
  if (i === undefined) throw new Error(`YAMNet has no class called "${name}"`);
  return i;
}

export function classIndices(list: readonly string[]): number[] {
  return list.map(classIndex);
}

/** Loudest score in a group of classes. A sigmoid output is per class, so the max says "something of this kind is there". */
export function groupScore(scores: Float32Array, group: readonly number[]): number {
  let best = 0;
  for (const i of group) {
    const v = scores[i] as number;
    if (v > best) best = v;
  }
  return best;
}
