import bank from "./bank.generated.json";
import type { Combination, Problem } from "./types";

/** The compiled problem bank. Rebuilt by `npm run build:bank -w @eti/knowledge`; a test fails if it is out of date. */
export const PROBLEMS: readonly Problem[] = (bank as unknown as { problems: Problem[] }).problems;
export const COMBINATIONS: readonly Combination[] = (bank as unknown as { combinations: Combination[] }).combinations;

const byId = new Map(PROBLEMS.map((p) => [p.id, p]));

export function getProblem(id: string): Problem | undefined {
  return byId.get(id);
}
