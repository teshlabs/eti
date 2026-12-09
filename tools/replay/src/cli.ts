#!/usr/bin/env -S npx tsx
import { readFileSync } from "node:fs";
import { createPlaceholderEngine } from "@eti/engine";
import { analyse, formatSummary } from "./analyse";
import { formatReport, replay } from "./replay";
import { parseWav, toMono } from "./wav";

// 10 ms, the cadence of the listen guard in plan.md section 7.
const BLOCK_SECONDS = 0.01;

function main(args: string[]): number {
  const path = args.find((a) => !a.startsWith("--"));
  const blocks = args.includes("--blocks");
  if (!path) {
    console.error("Usage: npm run replay -- <file.wav> [--blocks]");
    console.error("  Default: run the full analysis and list rings and guard problems.");
    console.error("  --blocks: print the raw level of every 10 ms block instead.");
    return 2;
  }
  const wav = parseWav(new Uint8Array(readFileSync(path)));
  const mono = toMono(wav);

  if (blocks) {
    const blockSize = Math.max(1, Math.round(wav.sampleRate * BLOCK_SECONDS));
    const result = replay(mono, createPlaceholderEngine(wav.sampleRate), blockSize);
    for (const report of result.reports) console.log(formatReport(report));
    return 0;
  }
  console.log(formatSummary(analyse(mono, wav.sampleRate)));
  return 0;
}

process.exitCode = main(process.argv.slice(2));
