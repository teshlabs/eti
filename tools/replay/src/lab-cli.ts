#!/usr/bin/env -S npx tsx
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { checkWrong, compareTimelines, formatClock, formatComparison, replayTimeline, type MomentSpan, type Timeline, type WrongMark } from "./lab";
import { parseWav, toMono } from "./wav";

/**
 * The replay lab from the command line.
 *
 *   lab run <service.wav> --offset 112 [--moments labels.json] [--out timeline.json]
 *   lab compare <old.json> <new.json> [--wrong eti-thats-wrong.json]
 *   lab against <git-ref> <service.wav> --offset 112 [--moments labels.json] [--wrong eti-thats-wrong.json]
 *
 * `against` builds the timeline with this checkout and with the engine at another git ref (in a
 * throwaway worktree that borrows this checkout's installed packages and this lab's own code), then
 * compares the two.
 */

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, "../../..");

function flag(args: string[], name: string): string | undefined {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
}
const positional = (args: string[]): string[] => args.filter((a, i) => !a.startsWith("--") && !(i > 0 && args[i - 1]!.startsWith("--")));

function readMoments(path: string | undefined): MomentSpan[] | undefined {
  if (!path) return undefined;
  const raw = JSON.parse(readFileSync(path, "utf8")) as { moments?: MomentSpan[] } | MomentSpan[];
  return Array.isArray(raw) ? raw : raw.moments;
}

function readWrong(path: string | undefined): WrongMark[] {
  if (!path) return [];
  const raw = JSON.parse(readFileSync(path, "utf8")) as { entries?: WrongMark[] };
  return raw.entries ?? [];
}

function gitVersion(cwd: string): string {
  try {
    return execFileSync("git", ["rev-parse", "--short", "HEAD"], { cwd, encoding: "utf8" }).trim();
  } catch {
    return "unknown";
  }
}

function run(args: string[]): Timeline {
  const [, wavPath] = positional(args);
  const offset = Number(flag(args, "offset"));
  if (!wavPath || !Number.isFinite(offset)) throw new Error("Usage: lab run <service.wav> --offset <dB> [--moments labels.json] [--out timeline.json]");
  const wav = parseWav(new Uint8Array(readFileSync(wavPath)));
  return replayTimeline(toMono(wav), wav.sampleRate, { offsetDb: offset, moments: readMoments(flag(args, "moments")) }, gitVersion(repo));
}

/** A worktree at `ref` whose node_modules points at this checkout's, except the @eti packages, which point at the worktree's own. */
function worktreeAt(ref: string): string {
  const dir = mkdtempSync(join(tmpdir(), "eti-lab-"));
  execFileSync("git", ["worktree", "add", "--detach", dir, ref], { cwd: repo, stdio: "ignore" });
  const mods = join(dir, "node_modules");
  mkdirSync(join(mods, "@eti"), { recursive: true });
  for (const name of readdirSync(join(repo, "node_modules"))) {
    if (name !== "@eti") symlinkSync(join(repo, "node_modules", name), join(mods, name));
  }
  for (const pkg of ["dsp", "engine", "knowledge", "mixers", "ml"]) symlinkSync(join(dir, "packages", pkg), join(mods, "@eti", pkg));
  // The lab itself comes from this checkout, so an older ref that had no lab can still be measured; only the engine is old.
  for (const file of ["lab.ts", "lab-cli.ts", "wav.ts"]) writeFileSync(join(dir, "tools/replay/src", file), readFileSync(join(here, file)));
  return dir;
}

function main(args: string[]): number {
  const command = args[0];
  if (command === "run") {
    const timeline = run(args);
    const out = flag(args, "out");
    if (out) writeFileSync(out, JSON.stringify(timeline, null, 2));
    for (const a of timeline.advice) console.log(`${formatClock(a.t)}  ${a.problemId}: ${a.instruction}`);
    console.log(`${timeline.advice.length} suggestions, ${timeline.rings.length} rings, ${formatClock(timeline.audioSeconds)} of audio (${timeline.version}).`);
    return 0;
  }
  if (command === "compare") {
    const [, a, b] = positional(args);
    if (!a || !b) throw new Error("Usage: lab compare <old.json> <new.json> [--wrong eti-thats-wrong.json]");
    const older = JSON.parse(readFileSync(a, "utf8")) as Timeline;
    const newer = JSON.parse(readFileSync(b, "utf8")) as Timeline;
    const wrong = readWrong(flag(args, "wrong"));
    console.log(formatComparison(compareTimelines(older, newer), checkWrong(older, wrong), checkWrong(newer, wrong)));
    return 0;
  }
  if (command === "against") {
    const [, ref, wavPath] = positional(args);
    if (!ref || !wavPath) throw new Error("Usage: lab against <git-ref> <service.wav> --offset <dB> [--moments labels.json] [--wrong eti-thats-wrong.json]");
    const rest = args.filter((x) => x !== "against" && x !== ref);
    const newer = run(["run", ...rest]);
    const dir = worktreeAt(ref);
    try {
      const out = join(dir, "timeline.json");
      const cli = join(dir, "tools/replay/src/lab-cli.ts");
      execFileSync("npx", ["tsx", cli, "run", ...rest.map((x) => (x === wavPath ? resolve(wavPath) : x)), "--out", out], { cwd: dir, stdio: "ignore" });
      const older = JSON.parse(readFileSync(out, "utf8")) as Timeline;
      const wrong = readWrong(flag(args, "wrong"));
      console.log(`Old: ${ref} (${older.version}). New: this checkout (${newer.version}).`);
      console.log(formatComparison(compareTimelines(older, newer), checkWrong(older, wrong), checkWrong(newer, wrong)));
    } finally {
      execFileSync("git", ["worktree", "remove", "--force", dir], { cwd: repo, stdio: "ignore" });
      rmSync(dir, { recursive: true, force: true });
    }
    return 0;
  }
  console.error("Usage: lab run|compare|against ... (see the top of tools/replay/src/lab-cli.ts)");
  return 2;
}

try {
  process.exitCode = main(process.argv.slice(2));
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 2;
}
