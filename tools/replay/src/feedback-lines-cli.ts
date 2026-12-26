import { appendFileSync, writeFileSync } from "node:fs";
import { testing } from "@eti/dsp";
import { runBench, type BenchRun, type BenchSource, type LoopRoom } from "./feedback-bench";

/**
 * Training and test data for the early feedback warning: simulated loops (feedback-bench.ts), each with
 * every line in the phone's spectrum described at every look (packages/dsp/src/feedback/lines.ts). One
 * JSON object per run, with the run's settings and its truth, so the labels are worked out from the
 * loop's own gain over time, not from what any detector said.
 *
 * Sets:
 * - train: rooms drawn at random (seeds from 1000), every source, rings at many speeds, near misses that
 *   stop just under the limit, and gains held well under it.
 * - bench: the six rooms and the run grid of feedback-bench-cli.ts. Rooms 101 to 303 are for choosing the
 *   model; 404 to 606 are kept back for the final figures and are never trained or tuned on.
 *
 * Usage: tsx src/feedback-lines-cli.ts OUT.jsonl train FIRST COUNT
 *        tsx src/feedback-lines-cli.ts OUT.jsonl bench ROOM_INDEXES   (for example 0,1,2)
 */

const [outArg, set, a, b] = process.argv.slice(2);
if (!outArg || (set !== "train" && set !== "bench")) throw new Error("usage: OUT.jsonl train FIRST COUNT | OUT.jsonl bench 0,1,2");
const out: string = outArg;
// Written run by run, as the runs keep the event loop busy and a stream would hold everything until the end.
writeFileSync(out, "");
const sources: BenchSource[] = ["speech", "sung vowel", "organ", "pad", "piano", "flute", "test tone", "silence"];

function write(set: string, kind: string, run: BenchRun): void {
  const result = runBench({ ...run, lineFeatures: true });
  appendFileSync(out, JSON.stringify({ set, kind, run, truth: result.truth, audibleSeconds: result.audibleSeconds, ringHz: result.ringHz, lines: result.lines }) + "\n");
  process.stdout.write(".");
}

if (set === "train") {
  const first = Number(a);
  const count = Number(b);
  for (let i = first; i < first + count; i++) {
    const rng = testing.createRng(1000 + i);
    const u = (lo: number, hi: number): number => lo + (hi - lo) * rng();
    const room: LoopRoom = { speakerToMicM: u(2.5, 9), speakerToPhoneM: u(6, 35), rt60Seconds: u(0.6, 3), seed: 1000 + i * 17 };
    const source = sources[Math.floor(rng() * sources.length)] as BenchSource;
    const noise = u(15, 40);
    const pick = rng();
    if (pick < 0.45) {
      // A ring: from well under the limit to over it, at speeds from a hurried push to a slow creep.
      const rampSeconds = u(8, 45);
      const rampStart = u(2, 6);
      const run: BenchRun = { room, source, seconds: rampStart + rampSeconds + 8, startMarginDb: u(-9, -5), endMarginDb: u(2, 5), rampStartSeconds: rampStart, rampEndSeconds: rampStart + rampSeconds, noiseUnderProgramDb: noise };
      write("train", "ring", run);
    } else if (pick < 0.65) {
      // A near miss: the gain creeps up and stops just under the limit, where a warning is still wanted.
      const rampSeconds = u(10, 30);
      const run: BenchRun = { room, source, seconds: 4 + rampSeconds + 12, startMarginDb: u(-9, -6), endMarginDb: u(-1.8, -0.5), rampStartSeconds: 4, rampEndSeconds: 4 + rampSeconds, noiseUnderProgramDb: noise };
      write("train", "near", run);
    } else {
      // Held well under the limit, where any warning is a false one.
      const margin = u(-10, -3);
      write("train", "safe", { room, source, seconds: 30, startMarginDb: margin, endMarginDb: margin, rampStartSeconds: 0, noiseUnderProgramDb: noise });
    }
  }
} else {
  const rooms: LoopRoom[] = [
    { speakerToMicM: 3, speakerToPhoneM: 8, rt60Seconds: 0.9, seed: 101 },
    { speakerToMicM: 6, speakerToPhoneM: 15, rt60Seconds: 1.4, seed: 202 },
    { speakerToMicM: 4, speakerToPhoneM: 25, rt60Seconds: 2.2, seed: 303 },
    { speakerToMicM: 8, speakerToPhoneM: 12, rt60Seconds: 1.8, seed: 404 },
    { speakerToMicM: 5, speakerToPhoneM: 18, rt60Seconds: 1.1, seed: 505 },
    { speakerToMicM: 3.5, speakerToPhoneM: 30, rt60Seconds: 2.6, seed: 606 },
  ];
  const ramps = [
    { seconds: 24, start: -6, end: 4, rampStart: 4, rampEnd: 16 },
    { seconds: 52, start: -6, end: 3, rampStart: 4, rampEnd: 44 },
  ];
  for (const index of (a ?? "").split(",").map(Number)) {
    const room = rooms[index] as LoopRoom;
    for (const source of ["speech", "sung vowel", "pad", "silence"] as BenchSource[]) {
      for (const r of ramps) write("bench", "ring", { room, source, seconds: r.seconds, startMarginDb: r.start, endMarginDb: r.end, rampStartSeconds: r.rampStart, rampEndSeconds: r.rampEnd });
    }
    for (const source of ["speech", "sung vowel", "organ", "pad", "piano", "flute", "test tone"] as BenchSource[]) {
      for (const margin of [-6, -3]) write("bench", "safe", { room, source, seconds: 40, startMarginDb: margin, endMarginDb: margin, rampStartSeconds: 0 });
    }
  }
}
process.stdout.write("\n");
