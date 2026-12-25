import { mkdirSync, writeFileSync } from "node:fs";
import { runBench, type BenchRun, type BenchSource, type LoopRoom } from "./feedback-bench";

/**
 * Writes the phone's signal of every feedback bench run (16-bit, 48 kHz) with its truth, so new early
 * warning measures can be tried on the same runs offline. Usage: tsx src/feedback-dump-cli.ts OUT_DIR [--rooms 0,1]
 */
const argv = process.argv.slice(2);
const out = argv[0] as string;
const roomsArg = argv.includes("--rooms") ? argv[argv.indexOf("--rooms") + 1] : undefined;
const extra = argv.includes("--extra") ? Number(argv[argv.indexOf("--extra") + 1]) : 0;
mkdirSync(out, { recursive: true });
const rooms: LoopRoom[] = [
  { speakerToMicM: 3, speakerToPhoneM: 8, rt60Seconds: 0.9, seed: 101 },
  { speakerToMicM: 6, speakerToPhoneM: 15, rt60Seconds: 1.4, seed: 202 },
  { speakerToMicM: 4, speakerToPhoneM: 25, rt60Seconds: 2.2, seed: 303 },
  { speakerToMicM: 8, speakerToPhoneM: 12, rt60Seconds: 1.8, seed: 404 },
  { speakerToMicM: 5, speakerToPhoneM: 18, rt60Seconds: 1.1, seed: 505 },
  { speakerToMicM: 3.5, speakerToPhoneM: 30, rt60Seconds: 2.6, seed: 606 },
];
// More rooms drawn at random, for the many-halls test: distances and reverberation across church sizes.
let s = 12345;
const rnd = (): number => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
for (let i = 0; i < extra; i++) rooms.push({ speakerToMicM: 2 + 8 * rnd(), speakerToPhoneM: 6 + 30 * rnd(), rt60Seconds: 0.5 + 2.7 * rnd(), seed: 1000 + i });
const ringSources: BenchSource[] = ["speech", "sung vowel", "pad", "piano", "organ", "silence"];
const safeSources: BenchSource[] = ["speech", "sung vowel", "organ", "pad", "piano", "flute", "test tone"];
const ramps = [
  { name: "fast", seconds: 24, start: -6, end: 4, rampStart: 4, rampEnd: 16 },
  { name: "slow", seconds: 52, start: -6, end: 3, rampStart: 4, rampEnd: 44 },
];
const use = roomsArg ? roomsArg.split(",").map((i) => rooms[Number(i)] as LoopRoom) : rooms;
const index: unknown[] = [];
let k = 0;
function save(set: string, run: BenchRun, ramp: string | null): void {
  const r = runBench({ ...run, keepPhone: true, ...(riseFeedback !== undefined ? { riseFeedback } : {}) });
  const phone = r.phone as Float32Array;
  const pcm = new Int16Array(phone.length);
  let peak = 1e-9;
  for (const v of phone) peak = Math.max(peak, Math.abs(v));
  for (let i = 0; i < phone.length; i++) pcm[i] = Math.round(((phone[i] as number) / peak) * 30000);
  const name = `${set}-r${roomsArg ?? "all"}-${String(k++).padStart(4, "0")}.pcm`;
  writeFileSync(`${out}/${name}`, Buffer.from(pcm.buffer));
  index.push({ file: name, set, ramp, run: { ...run, keepPhone: undefined }, truth: r.truth, audibleSeconds: r.audibleSeconds, ringHz: r.ringHz, ringingSeconds: r.ringingSeconds, buildingSeconds: r.buildingSeconds, ringingFrames: r.ringingFrames });
  // Written after every run, so a stopped dump keeps what it has.
  writeFileSync(`${out}/index-${roomsArg ?? "all"}.json`, JSON.stringify(index, null, 1));
  process.stdout.write(".");
}
// --near: loops held just under take-off. They ring on after each note but do not run away: the state a
// sound engineer hears as "about to feed back", which an early warning must catch.
const near = argv.includes("--near");
// The app's own setting unless asked: --no-rise for the tracker alone, --rise-all to keep every tracker ring.
const riseFeedback: boolean | undefined = argv.includes("--rise-all") ? true : argv.includes("--no-rise") ? false : undefined;
for (const room of use) {
  if (near) {
    for (const source of safeSources) for (const margin of [-0.8, -0.4]) save("near", { room, source, seconds: 30, startMarginDb: margin, endMarginDb: margin, rampStartSeconds: 0 }, null);
    continue;
  }
  for (const source of ringSources) for (const r of ramps) save("rings", { room, source, seconds: r.seconds, startMarginDb: r.start, endMarginDb: r.end, rampStartSeconds: r.rampStart, rampEndSeconds: r.rampEnd }, r.name);
  for (const source of safeSources) for (const margin of [-6, -3, -1.5]) save("safe", { room, source, seconds: 40, startMarginDb: margin, endMarginDb: margin, rampStartSeconds: 0 }, null);
}
writeFileSync(`${out}/index-${roomsArg ?? "all"}.json`, JSON.stringify(index, null, 1));
process.stdout.write("\n");
