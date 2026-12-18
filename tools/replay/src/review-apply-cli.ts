#!/usr/bin/env -S npx tsx
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { EvalSituation } from "./eval";
import { applyVerdicts, type VerdictFile } from "./review-apply";

// Usage: npm -w @eti/replay run review-apply -- eti-review-verdicts.json
const repo = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const path = process.argv[2];
if (!path) {
  console.error("Usage: npm -w @eti/replay run review-apply -- <eti-review-verdicts.json>");
  process.exit(2);
}
const file = JSON.parse(readFileSync(path, "utf8")) as VerdictFile;
const situationsPath = resolve(repo, "docs/eval/situations.json");
const situations = JSON.parse(readFileSync(situationsPath, "utf8")) as EvalSituation[];
const { situations: next, changed } = applyVerdicts(situations, file);
writeFileSync(situationsPath, JSON.stringify(next, null, 1) + "\n");
// Problem verdicts and every note are kept as they came, for the next change to the problem bank.
writeFileSync(resolve(repo, "docs/eval/problem-verdicts.json"), JSON.stringify({ problems: file.problems, situationNotes: Object.fromEntries(Object.entries(file.situations).filter(([, v]) => v.note).map(([k, v]) => [k, v.note])) }, null, 1) + "\n");
console.log(`${changed} situations now carry Daniel's answer. Problem verdicts are in docs/eval/problem-verdicts.json.`);
