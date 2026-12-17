#!/usr/bin/env -S npx tsx
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { EvalSituation } from "./eval";
import { reviewData } from "./review-data";

const repo = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const situations = JSON.parse(readFileSync(resolve(repo, "docs/eval/situations.json"), "utf8")) as EvalSituation[];
const out = resolve(repo, "apps/web/src/review/review-data.json");
writeFileSync(out, JSON.stringify(reviewData(situations), null, 1) + "\n");
console.log(`Wrote ${out}`);
