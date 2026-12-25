import { readFileSync, writeFileSync } from "node:fs";
import { runBench, type BenchResult, type BenchRun, type BenchSource, type LoopRoom } from "./feedback-bench";

/**
 * Measures feedback detection on simulated loops (see feedback-bench.ts). Two sets:
 * - rings: the volunteer pushes the gain from 6 dB under the loop's limit to 3 or 4 dB over it, fast or
 *   slowly, with speech, singing, a soft pad or nothing playing. Measured: whether Etí said ringing,
 *   how long before or after the ring became plain to hear, and whether the pitch it named is on the
 *   same graphic EQ slider as the ring.
 * - safe: the gain held 3 or 6 dB under the limit for 40 s with each source, including a flute-like
 *   tone, a held sung vowel and a steady test tone. Any ringing there is a false alarm.
 * Usage: tsx src/feedback-bench-cli.ts OUT.md [--quick] [--rooms 0,1,2]
 *        tsx src/feedback-bench-cli.ts OUT.md --merge PART1.json PART2.json ...
 * Each run also writes its rows to OUT.md with .json in place of .md, so runs split by room across
 * processes can be summed with --merge.
 */

const argv = process.argv.slice(2);
const quick = argv.includes("--quick");
const out = argv[0];
const roomsArg = argv.includes("--rooms") ? argv[argv.indexOf("--rooms") + 1] : undefined;
const mergeFrom = argv.includes("--merge") ? argv.slice(argv.indexOf("--merge") + 1) : null;
const earlyFeedback = argv.includes("--early");
const noRingModel = argv.includes("--no-model");

const rooms: LoopRoom[] = [
  { speakerToMicM: 3, speakerToPhoneM: 8, rt60Seconds: 0.9, seed: 101 },
  { speakerToMicM: 6, speakerToPhoneM: 15, rt60Seconds: 1.4, seed: 202 },
  { speakerToMicM: 4, speakerToPhoneM: 25, rt60Seconds: 2.2, seed: 303 },
  { speakerToMicM: 8, speakerToPhoneM: 12, rt60Seconds: 1.8, seed: 404 },
  { speakerToMicM: 5, speakerToPhoneM: 18, rt60Seconds: 1.1, seed: 505 },
  { speakerToMicM: 3.5, speakerToPhoneM: 30, rt60Seconds: 2.6, seed: 606 },
];
const ringSources: BenchSource[] = ["speech", "sung vowel", "pad", "silence"];
const safeSources: BenchSource[] = ["speech", "sung vowel", "organ", "pad", "piano", "flute", "test tone"];
// Each ramp holds at its end for 8 s more: a ring goes on until someone acts, so a late ring can still be caught.
const ramps = [
  { name: "fast", seconds: 24, start: -6, end: 4, rampStart: 4, rampEnd: 16 },
  { name: "slow", seconds: 52, start: -6, end: 3, rampStart: 4, rampEnd: 44 },
];

const cents = (a: number, b: number): number => 1200 * Math.log2(a / b);
type Row = { set: string; run: BenchRun; ramp?: string; result: BenchResult };
const rows: Row[] = mergeFrom ? mergeFrom.flatMap((f) => JSON.parse(readFileSync(f, "utf8")) as Row[]) : [];
const useRooms = mergeFrom ? [] : roomsArg ? roomsArg.split(",").map((i) => rooms[Number(i)] as LoopRoom) : quick ? rooms.slice(0, 2) : rooms;
for (const room of useRooms) {
  for (const source of ringSources) {
    for (const r of quick ? ramps.slice(0, 1) : ramps) {
      const run: BenchRun = { room, source, seconds: r.seconds, startMarginDb: r.start, endMarginDb: r.end, rampStartSeconds: r.rampStart, rampEndSeconds: r.rampEnd, earlyFeedback, noRingModel };
      rows.push({ set: "rings", run, ramp: r.name, result: runBench(run) });
      process.stdout.write(".");
    }
  }
  for (const source of safeSources) {
    for (const margin of quick ? [-6] : [-6, -3]) {
      const run: BenchRun = { room, source, seconds: quick ? 20 : 40, startMarginDb: margin, endMarginDb: margin, rampStartSeconds: 0, earlyFeedback, noRingModel };
      rows.push({ set: "safe", run, result: runBench(run) });
      process.stdout.write(".");
    }
  }
}
process.stdout.write("\n");

const rings = rows.filter((r) => r.set === "rings");
const rang = rings.filter((r) => r.result.audibleSeconds !== null);
const caught = rang.filter((r) => r.result.ringingSeconds !== null && r.result.ringingSeconds <= r.run.seconds);
const leads = caught.map((r) => (r.result.audibleSeconds as number) - (r.result.ringingSeconds as number)).sort((a, b) => a - b);
const pitchOk = caught.filter((r) => r.result.ringingHz !== null && r.result.ringHz !== null && Math.abs(cents(r.result.ringingHz, r.result.ringHz)) <= 200);
const sameSlider = caught.filter((r) => r.result.ringingHz !== null && r.result.ringHz !== null && Math.abs(cents(r.result.ringingHz, r.result.ringHz)) <= 100);
const early = caught.filter((r) => (r.result.ringingSeconds as number) < (r.result.truth.unitySeconds ?? 0));
const warned = rang.filter((r) => r.result.buildingSeconds !== null && r.result.buildingSeconds < (r.result.audibleSeconds as number));
const safe = rows.filter((r) => r.set === "safe");
const safeHours = safe.reduce((s, r) => s + r.run.seconds, 0) / 3600;
const falseRuns = safe.filter((r) => r.result.ringingFrames > 0);
const median = (a: number[]): number => (a.length ? (a[Math.floor((a.length - 1) / 2)] as number) : NaN);
const pct = (a: number, b: number): string => (b ? `${((100 * a) / b).toFixed(0)}%` : "n/a");

const lines = [
  "# Feedback detection on simulated loops",
  "",
  `Rings: ${rings.length} runs, ${rang.length} rang plainly (the ring 10 dB over its level when the loop first could ring).`,
  `- Etí said ringing in ${caught.length} of ${rang.length} (${pct(caught.length, rang.length)}).`,
  `- Time from Etí's alarm to the ring being plain to hear: median ${median(leads).toFixed(2)} s, worst ${leads.length ? (leads[0] as number).toFixed(2) : "n/a"} s (positive means before).`,
  `- Alarms before the loop could ring at all (impossible, so a false alarm in a ring run): ${early.length}.`,
  `- Pitch within a whole tone of the ring: ${pct(pitchOk.length, caught.length)}; within a semitone (the same graphic EQ slider or the next): ${pct(sameSlider.length, caught.length)}.`,
  `- The "building" warning came before the ring was plain in ${warned.length} of ${rang.length} (${pct(warned.length, rang.length)}).`,
  "",
  `Safe: ${safe.length} runs, ${(safeHours * 60).toFixed(0)} minutes with the gain held 3 or 6 dB under the limit.`,
  `- Runs with any ringing alarm: ${falseRuns.length} (${falseRuns.map((r) => `${r.run.source} at ${r.run.startMarginDb} dB, room ${r.run.room.seed}`).join("; ") || "none"}).`,
  `- Ringing frames: ${safe.reduce((s, r) => s + r.result.ringingFrames, 0)} of ${safe.reduce((s, r) => s + r.result.frames, 0)}.`,
  `- Runs with a "building" warning: ${safe.filter((r) => r.result.buildingSeconds !== null).length} (${[...new Set(safe.filter((r) => r.result.buildingSeconds !== null).map((r) => r.run.source))].join(", ") || "none"}).`,
  "",
  "| Set | Source | Room | Ramp or margin | Ring Hz | Audible s | Etí ringing s | Etí Hz | Building s |",
  "| --- | --- | --- | --- | --- | --- | --- | --- | --- |",
  ...rows.map((r) => {
    const f = (v: number | null, d = 1): string => (v === null ? "-" : v.toFixed(d));
    return `| ${r.set} | ${r.run.source} | ${r.run.room.seed} | ${r.ramp ?? `${r.run.startMarginDb} dB`} | ${f(r.result.ringHz, 0)} | ${f(r.result.audibleSeconds)} | ${f(r.result.ringingSeconds)} | ${f(r.result.ringingHz, 0)} | ${f(r.result.buildingSeconds)} |`;
  }),
];
console.log(lines.slice(0, 14).join("\n"));
if (out) {
  writeFileSync(out, lines.join("\n") + "\n");
  if (!mergeFrom) writeFileSync(out.replace(/\.md$/, ".json"), JSON.stringify(rows));
}
