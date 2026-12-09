#!/usr/bin/env -S npx tsx
import { readFileSync } from "node:fs";
import { formatEvalReport, scoreEval, type EvalSituation } from "./eval";

const file = process.argv[2] ?? "docs/eval/situations.json";
const situations = JSON.parse(readFileSync(file, "utf8")) as EvalSituation[];
const report = scoreEval(situations);
console.log(formatEvalReport(report));
// The exit code is the gate: no unsafe advice at all, and 80% agreement once Daniel has answered.
const agreement = report.agreementWithDaniel ?? report.agreementWithDraft;
process.exit(report.unsafe === 0 && agreement >= 0.8 ? 0 : 1);
