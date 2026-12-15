import { PROBLEMS, type Problem } from "@eti/knowledge";

/**
 * Everything the knowledge bank knows, grouped the way the Learn tab lists it: so a volunteer can
 * read ahead of time, not only when something is already wrong. Pure read of the bank's own public
 * list; nothing here changes what the engine raises or how it reasons.
 */

export interface LearnGroup {
  family: string;
  problems: Problem[];
}

const FAMILY_LABEL: Record<string, string> = {
  feedback: "Feedback",
  level: "How loud",
  tone: "Tone",
  "low-end": "Low end",
  voices: "Voices",
  balance: "Balance",
  dynamics: "Dynamics",
  room: "The room",
  system: "The system",
};

export function familyLabel(family: string): string {
  return FAMILY_LABEL[family] ?? family;
}

export function learnCatalog(problems: readonly Problem[] = PROBLEMS): LearnGroup[] {
  const byFamily = new Map<string, Problem[]>();
  for (const p of problems) {
    const list = byFamily.get(p.family) ?? [];
    list.push(p);
    byFamily.set(p.family, list);
  }
  return [...byFamily.entries()]
    .sort(([a], [b]) => familyLabel(a).localeCompare(familyLabel(b)))
    .map(([family, list]) => ({ family, problems: [...list].sort((a, b) => a.name.localeCompare(b.name)) }));
}
