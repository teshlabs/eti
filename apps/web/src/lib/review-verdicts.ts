/**
 * Daniel's verdicts on the 57 situations and the 50 problems, from the review page. Kept on the
 * phone until he shares them, then folded into docs/eval with `npm -w @eti/replay run review-apply`.
 * The shape is the one tools/replay/src/review-apply.ts reads; change both together.
 */

export type SituationVerdict = { verdict: "right" | "wrong" | "unsure"; answer?: string | null; note?: string };
export type ProblemVerdict = { verdict: "approve" | "change" | "unsure"; note?: string };

export interface Verdicts {
  kind: "eti-review-verdicts";
  situations: Record<string, SituationVerdict>;
  problems: Record<string, ProblemVerdict>;
}

const KEY = "eti.reviewVerdicts";

export function emptyVerdicts(): Verdicts {
  return { kind: "eti-review-verdicts", situations: {}, problems: {} };
}

export function readVerdicts(storage: Pick<Storage, "getItem"> | null): Verdicts {
  try {
    const raw = JSON.parse(storage?.getItem(KEY) ?? "null") as Partial<Verdicts> | null;
    if (raw?.kind !== "eti-review-verdicts" || typeof raw.situations !== "object" || typeof raw.problems !== "object") return emptyVerdicts();
    return { kind: "eti-review-verdicts", situations: { ...raw.situations }, problems: { ...raw.problems } };
  } catch {
    return emptyVerdicts();
  }
}

export function writeVerdicts(storage: Pick<Storage, "setItem"> | null, v: Verdicts): void {
  try {
    storage?.setItem(KEY, JSON.stringify(v));
  } catch {
    // The verdicts stay for this visit only.
  }
}

export function setSituation(v: Verdicts, id: string, verdict: SituationVerdict): Verdicts {
  return { ...v, situations: { ...v.situations, [id]: verdict } };
}

export function setProblem(v: Verdicts, id: string, verdict: ProblemVerdict): Verdicts {
  return { ...v, problems: { ...v.problems, [id]: verdict } };
}

/** How many have a verdict other than Not sure. */
export function progress(v: Verdicts): { situations: number; problems: number } {
  return {
    situations: Object.values(v.situations).filter((x) => x.verdict !== "unsure").length,
    problems: Object.values(v.problems).filter((x) => x.verdict !== "unsure").length,
  };
}
