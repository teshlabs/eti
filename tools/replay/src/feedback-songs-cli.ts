import RING_MODEL from "../../../packages/dsp/src/feedback/ring-model.json";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { createAnalysisPipeline } from "@eti/engine";

/**
 * False alarms on real music with no loop at all: every recording is played straight to the pipeline, and
 * any "ringing" is wrong. tsx src/feedback-songs-cli.ts DIR OUT.json [--part I --of N] [--no-rise]
 * DIR holds 48 kHz mono 32-bit float recordings (*.f32).
 */
const argv = process.argv.slice(2);
const dir = argv[0] as string;
const out = argv[1] as string;
const arg = (name: string, fallback: string): string => (argv.includes(name) ? (argv[argv.indexOf(name) + 1] as string) : fallback);
const part = Number(arg("--part", "0"));
const of = Number(arg("--of", "1"));
const SR = 48000;
const rows: { file: string; seconds: number; ringingFrames: number; buildingFrames: number; alarms: number; hz: number[] }[] = [];
for (const [i, file] of readdirSync(dir).filter((f) => f.endsWith(".f32")).sort().entries()) {
  if (i % of !== part) continue;
  const b = readFileSync(`${dir}/${file}`);
  const x = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
  const pipeline = createAnalysisPipeline({ sampleRate: SR, ...(argv.includes("--no-model") ? {} : { ringModel: RING_MODEL }), ...(argv.includes("--no-rise") ? { riseFeedback: false } : {}) });
  let ringingFrames = 0;
  let buildingFrames = 0;
  let alarms = 0;
  let was = false;
  const hz: number[] = [];
  for (let at = 0; at < x.length; at += SR / 10) {
    pipeline.push(x.subarray(at, Math.min(x.length, at + SR / 10)));
    const f = pipeline.frame().feedback;
    const ringing = f.status === "ringing";
    if (ringing) ringingFrames++;
    if (ringing && !was) {
      alarms++;
      hz.push(Math.round(f.tones.find((t) => t.state === "ringing")?.frequency ?? 0));
    }
    was = ringing;
    if (f.status === "watching" && f.tones.some((t) => t.building)) buildingFrames++;
  }
  rows.push({ file, seconds: x.length / SR, ringingFrames, buildingFrames, alarms, hz });
  writeFileSync(out, JSON.stringify(rows));
}
