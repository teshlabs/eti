#!/usr/bin/env -S npx tsx
import { formatClock, formatDuration } from "@eti/engine";
import { SUNDAY, runService } from "./service";

const run = runService(SUNDAY);
const r = run.report;
console.log(`${r.headline}: ${formatDuration(r.durationSeconds)} replayed in ${run.elapsedSeconds.toFixed(1)} s`);
console.log(r.summary);
for (const s of r.stats) console.log(`  ${s.label}: ${s.value}`);
console.log(r.loudestSentence);
console.log("Moments:", r.segments.map((s) => `${s.label} ${formatClock(s.from)}-${formatClock(s.to)}`).join(", "));
console.log("Advice shown:");
for (const a of run.advice) console.log(`  ${formatClock(a.t)}  ${a.problemId}: ${a.instruction}`);
console.log("Fixes:");
for (const f of r.fixes) console.log(`  ${formatClock(f.t)}  ${f.what}  ${f.result}`);
console.log("Rings:", r.rings.map((x) => `${formatClock(x.t)} ${x.hz ? Math.round(x.hz) : "?"} Hz`).join(", ") || "none");
console.log("Next Sunday:");
r.nextSunday.forEach((n, i) => console.log(`  ${i + 1}. ${n}`));
console.log(r.ears.sentence);
