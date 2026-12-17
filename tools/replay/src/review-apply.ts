import type { EvalSituation, Expected } from "./eval";

/** The file the review page exports. Kept in step with apps/web/src/lib/review-verdicts.ts. */
export interface VerdictFile {
  kind: "eti-review-verdicts";
  situations: Record<string, { verdict: "right" | "wrong" | "unsure"; answer?: string | null; note?: string }>;
  problems: Record<string, { verdict: "approve" | "change" | "unsure"; note?: string }>;
}

/**
 * Folds Daniel's verdicts into the situations. Right means the draft answer is his answer. Wrong with
 * an answer means that problem (or null, say nothing) is his answer. Wrong with no answer, and Not
 * sure, change nothing: the situation stays a draft until he gives one.
 */
export function applyVerdicts(situations: readonly EvalSituation[], file: VerdictFile): { situations: EvalSituation[]; changed: number } {
  if (file?.kind !== "eti-review-verdicts" || typeof file.situations !== "object") throw new Error("This is not a review verdicts file.");
  let changed = 0;
  const out = situations.map((s) => {
    const v = file.situations[s.id];
    if (!v) return s;
    let daniel: Expected | null = null;
    if (v.verdict === "right") daniel = s.expected;
    else if (v.verdict === "wrong" && v.answer !== undefined) daniel = { problem: v.answer };
    if (daniel === null) return s;
    changed += 1;
    return { ...s, daniel, status: "answered" };
  });
  return { situations: out, changed };
}
