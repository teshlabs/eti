// Applies the app's own reading (packages/ml) to per-frame class scores written by the measure step, and
// prints predictions in the shape training/eti_training/bench.py scores.
//   npx tsx training/scripts/predict_rules.mjs scores.json [calibration.json] > predictions.json
// scores.json: {"rows": [{"time": 1.2, "scores": [521 numbers], "head": {node id: probability}}, ...]}
// Each prediction also carries `entry_scores`, the evidence behind every rule entry, which the bench uses
// to choose thresholds. With a calibration file the frame is read as the app reads it after calibration,
// and with the head probabilities in each row, the fused way.
import { readFileSync } from "node:fs";
import { entryScores, readEntries } from "../../packages/ml/src/entry-rules.ts";
import { readFused, rulesCalibration } from "../../packages/ml/src/live-fusion.ts";

const { rows } = JSON.parse(readFileSync(process.argv[2], "utf8"));
const calibration = process.argv[3] ? JSON.parse(readFileSync(process.argv[3], "utf8")) : undefined;
const out = rows.map((r) => {
  const s = Float32Array.from(r.scores);
  let frame;
  if (!calibration) frame = readEntries(s, r.time);
  else if (calibration.fused) frame = readFused(s, r.head ?? null, r.time, calibration);
  else frame = readEntries(s, r.time, rulesCalibration(calibration));
  return { time: r.time, playing: Object.fromEntries(frame.playing.map((d) => [d.id, d.depth])), entry_scores: entryScores(s) };
});
console.log(JSON.stringify(out));
