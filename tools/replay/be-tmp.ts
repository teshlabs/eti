import { runTrial, summarise, table, syntheticTrial } from "./src/balance-eval";
const all = [];
const t0 = performance.now();
for (let s = 0; s < 4; s++) all.push(...runTrial(syntheticTrial(s)));
console.log(table(summarise(all)));
console.log("ms", Math.round(performance.now() - t0));
