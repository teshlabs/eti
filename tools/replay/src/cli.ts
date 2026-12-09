#!/usr/bin/env -S npx tsx
import { readFileSync } from "node:fs";
import { createPlaceholderEngine } from "@eti/engine";
import { formatReport, replay } from "./replay";
import { parseWav, toMono } from "./wav";

// 10 ms, the cadence of the listen guard in plan.md section 7.
const BLOCK_SECONDS = 0.01;

function main(args: string[]): number {
  const path = args.find((a) => !a.startsWith("--"));
  const quiet = args.includes("--quiet");
  if (!path) {
    console.error("Usage: npm run replay -- <file.wav> [--quiet]");
    return 2;
  }
  const wav = parseWav(new Uint8Array(readFileSync(path)));
  const mono = toMono(wav);
  const blockSize = Math.max(1, Math.round(wav.sampleRate * BLOCK_SECONDS));
  const result = replay(mono, createPlaceholderEngine(wav.sampleRate), blockSize);

  if (!quiet) for (const report of result.reports) console.log(formatReport(report));
  const factor = result.elapsedSeconds > 0 ? result.audioSeconds / result.elapsedSeconds : Infinity;
  console.log(
    `${result.reports.length} blocks, ${result.audioSeconds.toFixed(2)} s of audio at ${wav.sampleRate} Hz, ` +
      `replayed in ${result.elapsedSeconds.toFixed(3)} s (${Math.round(factor)}x real time)`,
  );
  return 0;
}

process.exitCode = main(process.argv.slice(2));
