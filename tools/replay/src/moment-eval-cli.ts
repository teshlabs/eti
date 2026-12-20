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

const models = await loadHearing(ear, { music: false });
// With --levels, each heard copy is set to a phone near the speakers (peaks at -6 dBFS) and one at the back
// (peaks at -36 dBFS), and read plain and level-matched; each variant is scored as its own row.
const levels = args.includes("--levels");
const variants: Array<{ label: string; db: number | null; levelMatch: boolean }> = levels
  ? [
      { label: "near plain", db: -6, levelMatch: false },
      { label: "near matched", db: -6, levelMatch: true },
      { label: "far plain", db: -36, levelMatch: false },
      { label: "far matched", db: -36, levelMatch: true },
    ]
  : [{ label: "", db: null, levelMatch: false }];
const atPeak = (x: Float32Array, db: number | null): Float32Array => {
  if (db === null) return x;
  let peak = 0;
  for (const v of x) peak = Math.max(peak, Math.abs(v));
  const g = 10 ** (db / 20) / Math.max(1e-9, peak);
  return x.map((v) => v * g);
};
const results: ClipResult[] = [];
const byVariant = new Map<string, ClipResult[]>();
let clipSeconds = 30;
for (const [i, name] of names.entries()) {
  const wav = parseWav(readFileSync(join(dataDir, name)));
  const mono = toMono(wav);
  clipSeconds = mono.length / wav.sampleRate;
  for (const condition of conditions) {
    const heardCopy = heardUnder(condition, mono, wav.sampleRate, 1000 + i);
    for (const v of variants) {
      const frames = await hear(models, atPeak(heardCopy, v.db), wav.sampleRate, v.levelMatch ? { levelMatch: true } : {});
      const r = summariseClip(name, labels[name]?.drive ?? "calm", condition, frames);
      results.push(r);
      const key = v.label;
      byVariant.set(key, [...(byVariant.get(key) ?? []), r]);
    }
  }
  if ((i + 1) % 10 === 0) console.log(`${i + 1} of ${names.length} songs`);
}

const scores = [...byVariant.entries()].flatMap(([label, rs]) =>
  scoreDrive(rs, clipSeconds)
    .filter((s) => conditions.includes(s.condition))
    .map((s) => ({ ...s, condition: (label ? `${s.condition} ${label}` : s.condition) as Condition })),
);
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
