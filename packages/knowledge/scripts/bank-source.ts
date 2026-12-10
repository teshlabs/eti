import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";
import { validateCombination, validateProblem } from "../src/validate";
import { FAMILIES, type Combination, type Problem } from "../src/types";

/** Reads every problem and combination file, checks them, and returns them in a stable order. Used by the build script and by the tests. */

const here = fileURLToPath(new URL(".", import.meta.url));
export const PROBLEMS_DIR = `${here}../problems`;
export const COMBINATIONS_DIR = `${here}../combinations`;

export interface BankSource {
  problems: Problem[];
  combinations: Combination[];
  errors: string[];
}

export function readBankSource(): BankSource {
  const errors: string[] = [];
  const problems: Problem[] = [];
  for (const file of readdirSync(PROBLEMS_DIR).filter((f) => f.endsWith(".yaml")).sort()) {
    const raw = parse(readFileSync(`${PROBLEMS_DIR}/${file}`, "utf8")) as unknown;
    const found = validateProblem(raw);
    errors.push(...found.map((e) => `${file}: ${e}`));
    const id = (raw as { id?: string } | null)?.id;
    if (found.length === 0 && id !== undefined && file !== `${id}.yaml`) errors.push(`${file}: the file name must be ${id}.yaml`);
    if (found.length === 0) problems.push(raw as Problem);
  }
  const seen = new Set<string>();
  for (const p of problems) {
    if (seen.has(p.id)) errors.push(`${p.id}: appears in two files`);
    seen.add(p.id);
  }
  const combinations: Combination[] = [];
  for (const file of readdirSync(COMBINATIONS_DIR).filter((f) => f.endsWith(".yaml")).sort()) {
    const list = parse(readFileSync(`${COMBINATIONS_DIR}/${file}`, "utf8")) as unknown;
    if (!Array.isArray(list)) {
      errors.push(`${file}: must be a list`);
      continue;
    }
    for (const item of list) {
      const found = validateCombination(item, [...seen]);
      errors.push(...found.map((e) => `${file}: ${e}`));
      if (found.length === 0) combinations.push(item as Combination);
    }
  }
  const order = (p: Problem): string => `${FAMILIES.indexOf(p.family).toString().padStart(2, "0")}-${p.id}`;
  problems.sort((a, b) => order(a).localeCompare(order(b)));
  return { problems, combinations, errors };
}

export function serialiseBank(source: BankSource): string {
  return JSON.stringify({ problems: source.problems, combinations: source.combinations }, null, 1) + "\n";
}
