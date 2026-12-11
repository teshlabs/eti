import type { Instrument, Moment } from "@eti/ml";
import type { Condition, Problem } from "./types";

/** What the engine knows at one moment, as plain values. Anything unmeasured is null or missing, and never satisfies a test. */
export interface Situation {
  metrics: Readonly<Record<string, number | null | undefined>>;
  flags: Readonly<Record<string, boolean | undefined>>;
  moment: Moment | null;
  /** True, false, or null when Etí cannot tell (such as the talking drum). */
  instruments: Readonly<Partial<Record<Instrument, boolean | null>>>;
  /**
   * False while nothing is playing: the room is quiet, or only noise is heard. Then only feedback is
   * judged. Left out (the evaluation set and single-rule tests), it means true.
   */
  programPresent?: boolean;
}

export function evaluate(condition: Condition, s: Situation): boolean {
  if ("all" in condition) return condition.all.every((c) => evaluate(c, s));
  if ("any" in condition) return condition.any.some((c) => evaluate(c, s));
  if ("not" in condition) return !evaluate(condition.not, s);
  if ("metric" in condition) {
    const v = s.metrics[condition.metric];
    if (typeof v !== "number" || !Number.isFinite(v)) return false;
    if (condition.gt !== undefined && !(v > condition.gt)) return false;
    if (condition.gte !== undefined && !(v >= condition.gte)) return false;
    if (condition.lt !== undefined && !(v < condition.lt)) return false;
    if (condition.lte !== undefined && !(v <= condition.lte)) return false;
    return true;
  }
  if ("flag" in condition) return s.flags[condition.flag] === true;
  if ("moment" in condition) return s.moment !== null && condition.moment.includes(s.moment);
  if ("instrument" in condition) {
    const seen = s.instruments[condition.instrument];
    // Not knowing is not the same as absent: a "not playing" test must not pass on a guess.
    return seen === null || seen === undefined ? false : seen === condition.present;
  }
  // persists_s is a duration, not a fact about this instant; the decision layer tracks it.
  return true;
}

export interface Match {
  /** Every test other than persistence holds right now. */
  holds: boolean;
  /** Seconds it must keep holding before the problem counts. */
  persistsSeconds: number;
}

export function matchProblem(problem: Problem, s: Situation): Match {
  let persistsSeconds = 0;
  let holds = true;
  for (const c of problem.detect.all) {
    if ("persists_s" in c) persistsSeconds = Math.max(persistsSeconds, c.persists_s);
    else if (!evaluate(c, s)) holds = false;
  }
  return { holds, persistsSeconds };
}

/** Severity 1 to 4 after the raise and lower tests. */
export function severityOf(problem: Problem, s: Situation): number {
  let level: number = problem.severity.base;
  for (const c of problem.severity.raise_if ?? []) if (evaluate(c, s)) level += 1;
  for (const c of problem.severity.lower_if ?? []) if (evaluate(c, s)) level -= 1;
  return Math.max(1, Math.min(4, level));
}

/** The first cause whose test holds; the last cause has no test and always matches. */
export function pickCause(problem: Problem, s: Situation): string {
  for (const cause of problem.causes) if (cause.when === undefined || evaluate(cause.when, s)) return cause.id;
  return (problem.causes[problem.causes.length - 1] as { id: string }).id;
}
