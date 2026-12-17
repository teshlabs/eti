import bank from "../../../packages/knowledge/src/bank.generated.json" with { type: "json" };
import { runSituation, type EvalSituation, type Expected } from "./eval";

/**
 * What Daniel's review page shows: the 57 situations with what Etí says today, and the 50 problems
 * in plain words. The page cannot run the eval itself (the engine's decision layer runs over 30
 * simulated seconds per situation), so this is worked out here and saved beside the page.
 * `npm -w @eti/replay run review-data` writes it; a test fails when the saved copy is out of date.
 */

export interface ReviewSituation {
  id: string;
  title: string;
  plain: string;
  moment: string;
  draft: Expected;
  why: string;
  /** Daniel's answer already in situations.json, or null. */
  daniel: Expected | null;
  etiSays: { problem: string; control: string; action: string; instruction: string } | null;
  unsafe: string[];
}

export interface ReviewProblem {
  id: string;
  name: string;
  family: string;
  status: string;
  measurable: boolean;
  causes: string[];
  fixes: string[];
  words: { symptom: string; why: string; means: string; careful: string };
}

export interface ReviewData {
  situations: ReviewSituation[];
  problems: ReviewProblem[];
}

interface BankFix {
  control: string;
  action: string;
  amount_db?: number;
  freq_hz?: number;
  hint?: string;
}
interface BankProblem {
  id: string;
  name: string;
  family: string;
  status: string;
  measurable: boolean;
  causes: Array<{ id: string; label: string }>;
  fixes: Record<string, BankFix[]>;
  words: { symptom?: string; why?: string; means?: string; careful?: string };
}

function fixWords(f: BankFix): string {
  const amount = f.amount_db !== undefined ? ` ${f.amount_db} dB` : "";
  const freq = f.freq_hz !== undefined ? ` at ${f.freq_hz >= 1000 ? `${f.freq_hz / 1000} kHz` : `${f.freq_hz} Hz`}` : "";
  return `${f.control} ${f.action.replace(/_/g, " ")}${amount}${freq}${f.hint ? ` (${f.hint})` : ""}`;
}

export function reviewData(situations: readonly EvalSituation[]): ReviewData {
  return {
    situations: situations.map((s) => {
      const o = runSituation(s);
      return {
        id: s.id,
        title: s.title,
        plain: s.plain,
        moment: s.moment,
        draft: s.expected,
        why: s.why,
        daniel: s.daniel,
        etiSays: o.answer ? { problem: o.answer.problem, control: o.answer.control, action: o.answer.action, instruction: o.answer.instruction } : null,
        unsafe: o.unsafe,
      };
    }),
    problems: (bank.problems as unknown as BankProblem[]).map((p) => ({
      id: p.id,
      name: p.name,
      family: p.family,
      status: p.status,
      measurable: p.measurable,
      causes: p.causes.map((c) => c.label),
      fixes: [...new Set(Object.values(p.fixes).flat().map(fixWords))],
      words: { symptom: p.words.symptom ?? "", why: p.words.why ?? "", means: p.words.means ?? "", careful: p.words.careful ?? "" },
    })),
  };
}
