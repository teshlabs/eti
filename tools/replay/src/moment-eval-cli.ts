import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { hear, loadHearing, type Ear } from "./hears";
import { CONDITIONS, heardUnder, scoreDrive, summariseClip, type ClipResult, type Condition, type Drive } from "./moment-eval";
import { parseWav, toMono } from "./wav";

/**
 * Usage:
 *
 *   tsx src/moment-eval-cli.ts DATA_DIR LABELS.json OUT_DIR [--ear mn10|yamnet] [--limit N] [--conditions a,b]
 *
 * DATA_DIR holds 48 kHz WAVs named in LABELS.json, a map from file name to {"drive": "driving"|"calm"}.
 * The songs are evaluation only and are not part of the repo; the workflow that fetches them records
 * their licences next to the results.
 */

const args = process.argv.slice(2);
const flag = (name: string): string | undefined => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const [dataDir, labelsPath, outDir] = args.filter((a, i) => !a.startsWith("--") && !(args[i - 1] ?? "").startsWith("--"));
if (!dataDir || !labelsPath || !outDir) throw new Error("Usage: moment-eval-cli.ts DATA_DIR LABELS.json OUT_DIR [--ear mn10|yamnet] [--limit N] [--conditions a,b]");
const ear = (flag("--ear") ?? "mn10") as Ear;
const limit = Number(flag("--limit") ?? 0);
const conditions = (flag("--conditions")?.split(",") ?? CONDITIONS) as Condition[];

const labels = JSON.parse(readFileSync(labelsPath, "utf8")) as Record<string, { drive: Drive }>;
let names = Object.keys(labels).sort();
if (limit > 0) {
  // An even share of each end of the scale.
  const driving = names.filter((n) => labels[n]?.drive === "driving").slice(0, Math.ceil(limit / 2));
  const calm = names.filter((n) => labels[n]?.drive === "calm").slice(0, Math.floor(limit / 2));
  names = [...driving, ...calm];
}

const models = await loadHearing(ear, { music: true });
const results: ClipResult[] = [];
let clipSeconds = 30;
for (const [i, name] of names.entries()) {
  const wav = parseWav(readFileSync(join(dataDir, name)));
  const mono = toMono(wav);
  clipSeconds = mono.length / wav.sampleRate;
  for (const condition of conditions) {
    const audio = heardUnder(condition, mono, wav.sampleRate, 1000 + i);
    const frames = await hear(models, audio, wav.sampleRate);
    results.push(summariseClip(name, labels[name]?.drive ?? "calm", condition, frames));
  }
  if ((i + 1) % 10 === 0) console.log(`${i + 1} of ${names.length} songs`);
}

const scores = scoreDrive(results, clipSeconds).filter((s) => conditions.includes(s.condition));
mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, `moment-eval-${ear}.json`), JSON.stringify({ ear, scores, results }, null, 1));
const pct = (x: number): string => `${Math.round(100 * x)}%`;
const md = [
  `# Praise or worship on real songs (${ear})`,
  "",
  `${names.length} songs. Driving and calm come from the Echo Nest energy and danceability that ship with FMA. Called praise means the moment tracker showed Praise for more than half of the clip after it settled.`,
  "",
  "| Heard | Songs | Driving songs called praise | Calm songs called praise | Moment changes a minute |",
  "| --- | --- | --- | --- | --- |",
  ...scores.map((s) => `| ${s.condition} | ${s.clips} | ${pct(s.drivingAsPraise)} | ${pct(s.calmAsPraise)} | ${s.changesPerMinute.toFixed(2)} |`),
  "",
];
writeFileSync(join(outDir, `moment-eval-${ear}.md`), md.join("\n"));
console.log(md.join("\n"));
