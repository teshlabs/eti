import { appendFileSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { createLineWatcher, createRiseWatcher, riseSpectrum, testing, LINE_FEATURES } from "@eti/dsp";
import { createAnalysisPipeline } from "@eti/engine";
import { runBench, type BenchRun, type BenchSource } from "./feedback-bench";
import { HALLS, hallRoom } from "./feedback-halls";

/**
 * Data for the ring model: every line in the phone's spectrum at every look, beside what the detector as it
 * is would call there, for simulated loops with their truth and for real recordings with no loop.
 *
 *   tsx src/feedback-ring-data-cli.ts OUT loops SONGS FIRST COUNT [--eval]
 *   tsx src/feedback-ring-data-cli.ts OUT songs SONGS FIRST COUNT
 *
 * Writes OUT.bin (float32 rows: run, t, hz, called, then the line's features) and OUT.jsonl (one run a
 * line, with the detector's ringing calls as [t, hz]). With --eval the loops are the hall bench's rings
 * and safe runs in the rooms FIRST to FIRST+COUNT, which training never draws.
 */
const [out, kind, dir, firstArg, countArg] = process.argv.slice(2) as [string, "loops" | "songs", string, string, string];
const evaluation = process.argv.includes("--eval");
const SR = 48000;
const songs = readdirSync(dir).filter((f) => f.endsWith(".f32")).sort();
const load = (i: number): Float32Array => {
  const b = readFileSync(`${dir}/${songs[i % songs.length] as string}`);
  return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
};
writeFileSync(`${out}.bin`, "");
writeFileSync(`${out}.jsonl`, "");
let id = 0;

function read(phone: Float32Array, meta: object): void {
  const calls: [number, number][] = [];
  const rows: number[] = [];
  const rise = riseSpectrum(SR);
  const watcher = createLineWatcher({ sampleRate: rise.sampleRate, fftSize: rise.fftSize, frameIntervalSeconds: 0.1, lowHz: 150, highHz: 5000 });
  let now = 0;
  let ringing: number[] = [];
  const feed = createRiseWatcher({
    sampleRate: SR,
    onSpectrum: (power) => {
      for (const l of watcher.update(power) ?? []) {
        const called = ringing.some((hz) => Math.abs(1200 * Math.log2(hz / l.frequency)) <= 60) ? 1 : 0;
        rows.push(id, now, l.frequency, called, ...l.features);
      }
    },
  });
  const pipeline = createAnalysisPipeline({ sampleRate: SR });
  for (let at = 0; at < phone.length; at += SR / 10) {
    const block = phone.subarray(at, Math.min(phone.length, at + SR / 10));
    now = (at + block.length) / SR;
    pipeline.push(block);
    const f = pipeline.frame().feedback;
    ringing = f.status === "ringing" ? f.tones.filter((t) => t.state === "ringing").map((t) => t.frequency) : [];
    for (const hz of ringing) calls.push([Math.round(now * 10) / 10, Math.round(hz * 10) / 10]);
    feed.push(block);
  }
  appendFileSync(`${out}.bin`, Buffer.from(Float32Array.from(rows).buffer));
  appendFileSync(`${out}.jsonl`, JSON.stringify({ id, width: 4 + LINE_FEATURES.length, ...meta, calls }) + "\n");
  id++;
}

function loop(run: BenchRun, meta: object): void {
  const r = runBench({ ...run, keepPhone: true, lineFeatures: false });
  read(r.phone as Float32Array, { ...meta, kind: "loop", source: run.source, seconds: run.seconds, unitySeconds: r.truth.unitySeconds, audibleSeconds: r.audibleSeconds, ringHz: r.ringHz, startMarginDb: run.startMarginDb, endMarginDb: run.endMarginDb });
}

const first = Number(firstArg);
const count = Number(countArg);
if (kind === "songs") {
  for (let i = first; i < first + count && i < songs.length; i++) read(load(i), { kind: "song", file: songs[i] });
} else if (evaluation) {
  for (let hall = 0; hall < HALLS.length; hall++) {
    for (let r = first; r < first + count; r++) {
      const room = hallRoom(hall, r);
      let k = 37 * hall + 11 * r;
      for (const source of ["speech", "sung vowel", "pad", "silence", "song", "song"] as BenchSource[]) {
        const programme = source === "song" ? { programme: load(k++) } : {};
        loop({ room, source, seconds: 24, startMarginDb: -6, endMarginDb: 4, rampStartSeconds: 4, rampEndSeconds: 16, ...programme }, { set: "rings", ramp: "fast", hall });
        loop({ room, source, seconds: 52, startMarginDb: -6, endMarginDb: 3, rampStartSeconds: 4, rampEndSeconds: 44, ...programme }, { set: "rings", ramp: "slow", hall });
      }
      for (const source of ["speech", "sung vowel", "organ", "pad", "piano", "flute", "song", "song", "song", "song"] as BenchSource[]) {
        for (const margin of [-6, -3]) {
          const programme = source === "song" ? { programme: load(k++) } : {};
          loop({ room, source, seconds: 40, startMarginDb: margin, endMarginDb: margin, rampStartSeconds: 0, ...programme }, { set: "safe", margin, hall });
        }
      }
    }
  }
} else {
  const sources: BenchSource[] = ["speech", "sung vowel", "organ", "pad", "piano", "flute", "test tone", "silence", "song", "song", "song", "song", "song", "song", "song", "song"];
  for (let i = first; i < first + count; i++) {
    const rng = testing.createRng(5000 + i);
    const u = (lo: number, hi: number): number => lo + (hi - lo) * rng();
    const hall = Math.floor(rng() * HALLS.length);
    // Rooms 100 and up: the hall bench draws 0 to 3, so no test room is ever trained on.
    const room = hallRoom(hall, 100 + i);
    const source = sources[Math.floor(rng() * sources.length)] as BenchSource;
    const extra = { noiseUnderProgramDb: u(15, 40), ...(source === "song" ? { programme: load(i) } : {}) };
    if (rng() < 0.7) {
      const ramp = u(8, 40);
      const start = u(2, 6);
      loop({ room, source, seconds: start + ramp + 8, startMarginDb: u(-9, -5), endMarginDb: u(2, 5), rampStartSeconds: start, rampEndSeconds: start + ramp, ...extra }, { set: "train", hall });
    } else {
      const margin = u(-10, -3);
      loop({ room, source, seconds: 30, startMarginDb: margin, endMarginDb: margin, rampStartSeconds: 0, ...extra }, { set: "train", hall });
    }
  }
}
