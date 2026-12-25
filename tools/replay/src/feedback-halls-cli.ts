import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { runBench, type BenchResult, type BenchRun, type BenchSource } from "./feedback-bench";
import { HALLS, hallRoom } from "./feedback-halls";

/**
 * Feedback warnings hall by hall (feedback-halls.ts), with synthetic sources and real recordings driving the
 * loop. Runs can be split over processes and summed.
 *
 *   tsx src/feedback-halls-cli.ts run OUT.json --songs DIR [--rooms 3] [--from 0] [--part I --of N] [--no-rise]
 *   tsx src/feedback-halls-cli.ts report OUT.md PART.json ...
 *
 * DIR holds 48 kHz mono 32-bit float recordings (*.f32).
 */
const argv = process.argv.slice(2);
const arg = (name: string, fallback: string): string => (argv.includes(name) ? (argv[argv.indexOf(name) + 1] as string) : fallback);
type Row = { hall: number; set: "rings" | "safe"; source: BenchSource; margin: number | string; result: BenchResult };

if (argv[0] === "run") {
  const out = argv[1] as string;
  const dir = arg("--songs", "");
  const songs = readdirSync(dir).filter((f) => f.endsWith(".f32")).sort();
  const load = (i: number): Float32Array => {
    const b = readFileSync(`${dir}/${songs[i % songs.length] as string}`);
    return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
  };
  const rooms = Number(arg("--rooms", "3"));
  const from = Number(arg("--from", "0"));
  const part = Number(arg("--part", "0"));
  const of = Number(arg("--of", "1"));
  const riseFeedback = argv.includes("--no-rise") ? false : undefined;
  const runs: { hall: number; set: "rings" | "safe"; margin: number | string; run: () => BenchRun }[] = [];
  let song = from * 1000;
  for (let hall = 0; hall < HALLS.length; hall++) {
    for (let r = from; r < from + rooms; r++) {
      const room = hallRoom(hall, r);
      for (const source of ["speech", "sung vowel", "pad", "silence", "song", "song"] as BenchSource[]) {
        const k = source === "song" ? song++ : 0;
        for (const ramp of [{ name: "fast", seconds: 24, end: 4, rampEnd: 16 }, { name: "slow", seconds: 52, end: 3, rampEnd: 44 }]) {
          runs.push({ hall, set: "rings", margin: ramp.name, run: () => ({ room, source, seconds: ramp.seconds, startMarginDb: -6, endMarginDb: ramp.end, rampStartSeconds: 4, rampEndSeconds: ramp.rampEnd, ...(source === "song" ? { programme: load(k) } : {}) }) });
        }
      }
      for (const source of ["speech", "sung vowel", "organ", "pad", "piano", "flute", "song", "song", "song", "song"] as BenchSource[]) {
        for (const margin of [-6, -3]) {
          const k = source === "song" ? song++ : 0;
          runs.push({ hall, set: "safe", margin, run: () => ({ room, source, seconds: 40, startMarginDb: margin, endMarginDb: margin, rampStartSeconds: 0, ...(source === "song" ? { programme: load(k) } : {}) }) });
        }
      }
    }
  }
  const rows: Row[] = [];
  runs.forEach((r, i) => {
    if (i % of !== part) return;
    const run = r.run();
    const result = runBench({ ...run, ...(riseFeedback === false ? { riseFeedback } : {}), ...(argv.includes("--no-model") ? { noRingModel: true } : {}) });
    rows.push({ hall: r.hall, set: r.set, source: run.source, margin: r.margin, result });
    writeFileSync(out, JSON.stringify(rows));
  });
} else {
  const out = argv[1] as string;
  const rows = argv.slice(2).flatMap((f) => JSON.parse(readFileSync(f, "utf8")) as Row[]);
  const median = (a: number[]): number => (a.length ? ([...a].sort((x, y) => x - y)[Math.floor((a.length - 1) / 2)] as number) : NaN);
  const summarise = (name: string, some: Row[]): string => {
    const rang = some.filter((r) => r.set === "rings" && r.result.audibleSeconds !== null);
    const caught = rang.filter((r) => r.result.ringingSeconds !== null);
    const after = caught.map((r) => (r.result.ringingSeconds as number) - (r.result.audibleSeconds as number));
    const safe = some.filter((r) => r.set === "safe");
    const wrong = safe.filter((r) => r.result.ringingFrames > 0);
    return `| ${name} | ${caught.length} of ${rang.length} | ${median(after).toFixed(1)} s | ${after.filter((a) => a <= 0).length} | ${after.filter((a) => a <= 1).length} | ${after.filter((a) => a > 3).length} | ${wrong.length} of ${safe.length} | ${wrong.filter((r) => r.source === "song").length} of ${safe.filter((r) => r.source === "song").length} |`;
  };
  const table = [
    "| Hall | Rings caught | Median after plain | Called before plain | Within 1 s | Later than 3 s | Safe loops called ringing | Of those, real songs |",
    "| --- | --- | --- | --- | --- | --- | --- | --- |",
    ...HALLS.map((h, i) => summarise(h.name, rows.filter((r) => r.hall === i))),
    summarise("all halls", rows),
    summarise("all halls, real songs only", rows.filter((r) => r.source === "song")),
  ].join("\n");
  writeFileSync(out, table + "\n");
  console.log(table);
}
