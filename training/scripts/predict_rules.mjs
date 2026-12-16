// Applies the app's own rules (packages/ml/src/entry-rules.ts) to per-frame class scores written by
// the measure step, and prints predictions in the shape training/eti_training/bench.py scores.
//   npx tsx training/scripts/predict_rules.mjs scores.json > predictions.json
// scores.json: {"rows": [{"time": 1.2, "scores": [521 numbers]}, ...]}
import { readFileSync } from "node:fs";
import { readEntries } from "../../packages/ml/src/entry-rules.ts";

const { rows } = JSON.parse(readFileSync(process.argv[2], "utf8"));
const out = rows.map((r) => {
  const frame = readEntries(Float32Array.from(r.scores), r.time);
  return { time: r.time, playing: Object.fromEntries(frame.playing.map((d) => [d.id, d.depth])) };
});
console.log(JSON.stringify(out));
