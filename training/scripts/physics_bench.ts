/**
 * Measures the talking-drum physics check on Etí Church Bench windows cut by physics_windows.py.
 *
 *   npx tsx training/scripts/physics_bench.ts DIR OUT.json
 *
 * Scores every window of DIR/val and DIR/test with the same talkingDrumGlide the app runs. The cutoff
 * is the lowest one whose precision on validation windows where something struck plays reaches 80 %;
 * the test split is then read at that cutoff, never used to choose it. Writes the cutoff (null when no
 * cutoff reaches the target) and both splits' numbers.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { talkingDrumGlide } from "../../packages/ml/src/physics";

const WIN = 15600;
const RATE = 16000;
const TARGET = 0.8;

interface Row {
  piece: string;
  hop: number;
  talkingDrum: boolean;
  struck: boolean;
  voice: boolean;
}

function score(dir: string, split: string): { rows: Row[]; scores: number[]; weight: number } {
  const meta = JSON.parse(readFileSync(join(dir, `${split}.json`), "utf8")) as { negativeWeight: number; rows: Row[] };
  const raw = readFileSync(join(dir, `${split}.i16`));
  const ints = new Int16Array(raw.buffer, raw.byteOffset, raw.byteLength / 2);
  const scores: number[] = [];
  const window = new Float32Array(WIN);
  for (let k = 0; k < meta.rows.length; k++) {
    for (let i = 0; i < WIN; i++) window[i] = (ints[k * WIN + i] as number) / 32768;
    scores.push(talkingDrumGlide(window, RATE));
  }
  return { rows: meta.rows, scores, weight: meta.negativeWeight };
}

/** Precision and recall at a cutoff, among windows where something struck plays (the reader's own gate). */
function at(s: ReturnType<typeof score>, cutoff: number) {
  let tp = 0;
  let fp = 0;
  let positives = 0;
  s.rows.forEach((r, k) => {
    if (!r.struck) return;
    const claimed = (s.scores[k] as number) >= cutoff;
    if (r.talkingDrum) {
      positives++;
      if (claimed) tp++;
    } else if (claimed) fp += s.weight;
  });
  return { cutoff, tp, fp: Math.round(fp), precision: tp + fp === 0 ? null : tp / (tp + fp), recall: positives === 0 ? 0 : tp / positives, positives };
}

const [dir, out] = process.argv.slice(2);
if (!dir || !out) throw new Error("usage: physics_bench.ts DIR OUT.json");
const started = Date.now();
const val = score(dir, "val");
const test = score(dir, "test");
const msPerWindow = (Date.now() - started) / (val.rows.length + test.rows.length);
const grid = Array.from({ length: 20 }, (_, i) => Math.round((0.05 + i * 0.05) * 100) / 100);
const curve = grid.map((c) => at(val, c));
const chosen = curve.find((p) => p.tp >= 20 && p.precision !== null && p.precision >= TARGET) ?? null;
const result = {
  target: TARGET,
  cutoff: chosen ? chosen.cutoff : null,
  msPerWindow: Math.round(msPerWindow * 100) / 100,
  val: curve,
  test: chosen ? at(test, chosen.cutoff) : null,
  testCurve: grid.map((c) => at(test, c)),
};
writeFileSync(out, JSON.stringify(result, null, 1));
console.log(JSON.stringify({ cutoff: result.cutoff, msPerWindow: result.msPerWindow, test: result.test }));
for (const p of curve) console.log(`val cutoff ${p.cutoff}: precision ${p.precision === null ? "-" : p.precision.toFixed(3)} recall ${p.recall.toFixed(3)} tp ${p.tp} fp ${p.fp}`);
