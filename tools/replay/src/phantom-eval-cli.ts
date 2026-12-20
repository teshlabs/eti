import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createSteadyHearing, instrumentNode, type FamilyId, type SteadyHearingOptions } from "@eti/ml";
import { hear, loadHearing, type Ear } from "./hears";
import { CONDITIONS, heardUnder, type Condition } from "./moment-eval";
import { parseWav, toMono } from "./wav";

/**
 * Instruments named where they are not playing, on real recordings of one sound alone: a singer, a
 * piano, a keyboard, a bass guitar, a drum kit, a crowd (FSD50K, CC0 and CC BY, fetched by
 * training/scripts/fetch_sources.py with each clip's licence). Each clip is heard as recorded, from a
 * small speaker into a small room, and through a church PA into a big room, by the reading the app
 * ran before round 4 (round3) and by the one it runs now (music head on). Measured twice: on every
 * half-second reading, and on the list the screen shows after the steady filter.
 *
 * Usage: tsx src/phantom-eval-cli.ts DATA_DIR OUT_DIR [--ear mn10|yamnet] [--per-entry N] [--candidate DIR]
 *
 * --candidate adds a music head not yet shipped, read from DIR (music-head.json and its weights).
 */

interface Clip {
  entry: string;
  file: string;
  licence: string;
}

/** What may be named on a clip of each entry. A singer may be heard as speech too; a crowd is voices. */
const ALLOWED: Record<string, readonly FamilyId[]> = {
  "lead-vocal": ["voices"],
  "acoustic-piano": ["keys"],
  keys: ["keys"],
  "electric-bass": ["bass"],
  kit: ["drums", "percussion"],
  kick: ["drums", "percussion"],
  crowd: ["voices"],
};
const MEASURE_LICENCES = ["CC0", "CC-BY", "CC-BY-SA"];
const SETTLE_SECONDS = 3;

const args = process.argv.slice(2);
const flag = (name: string): string | undefined => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const [dataDir, outDir] = args.filter((a, i) => !a.startsWith("--") && !(args[i - 1] ?? "").startsWith("--"));
if (!dataDir || !outDir) throw new Error("Usage: phantom-eval-cli.ts DATA_DIR OUT_DIR [--ear mn10|yamnet] [--per-entry N] [--candidate DIR]");
const ear = (flag("--ear") ?? "mn10") as Ear;
const perEntry = Number(flag("--per-entry") ?? 15);

const sources = JSON.parse(readFileSync(join(dataDir, "sources.json"), "utf8")) as Clip[];
const clips: Clip[] = [];
for (const entry of Object.keys(ALLOWED)) clips.push(...sources.filter((s) => s.entry === entry && MEASURE_LICENCES.includes(s.licence)).slice(0, perEntry));
console.log(`${clips.length} clips`);

interface Tally {
  clips: number;
  /** Clips where the screen showed a family that was not playing, by family. */
  shownClips: Partial<Record<FamilyId, number>>;
  /** Clips where the screen showed anything that was not playing. */
  anyShown: number;
  /** Half-second readings naming anything not playing, over all readings. */
  rawFrames: number;
  frames: number;
}

const candidate = flag("--candidate");
const readings: Record<string, Awaited<ReturnType<typeof loadHearing>>> = { round3: await loadHearing(ear, { music: false }), music: await loadHearing(ear, { music: true }) };
if (candidate) readings["candidate"] = await loadHearing(ear, { music: true, musicDir: candidate });
/** The steady list as shipped, and one that waits for a part in most views of six seconds before showing it. */
const STEADY: Record<string, SteadyHearingOptions> = { now: {}, "6s": { showWindowSeconds: 6, showHits: 9 } };
const tallies: Record<string, Tally> = {};
for (const [i, clip] of clips.entries()) {
  let samples: Float32Array;
  let rate: number;
  try {
    const wav = parseWav(new Uint8Array(readFileSync(join(dataDir, clip.file))));
    samples = toMono(wav).subarray(0, wav.sampleRate * 20);
    rate = wav.sampleRate;
  } catch {
    continue;
  }
  const allowed = ALLOWED[clip.entry] ?? [];
  for (const condition of CONDITIONS as readonly Condition[]) {
    const audio = heardUnder(condition, samples, rate, 2000 + i);
    for (const [name, models] of Object.entries(readings)) {
      const frames = await hear(models, audio, rate);
      for (const [steadyName, steadyOptions] of Object.entries(STEADY)) {
        const key = `${name}|${steadyName}|${condition}`;
        const t = (tallies[key] ??= { clips: 0, shownClips: {}, anyShown: 0, rawFrames: 0, frames: 0 });
        const steady = createSteadyHearing(steadyOptions);
        const shownWrong = new Set<FamilyId>();
        for (const f of frames) {
          const shown = steady.update(f.frame);
          if (f.timeSeconds < SETTLE_SECONDS) continue;
          t.frames++;
          if (f.frame.playing.some((d) => !allowed.includes(instrumentNode(d.id)?.family ?? "other"))) t.rawFrames++;
          for (const d of shown.playing) {
            const fam = instrumentNode(d.id)?.family ?? "other";
            if (!allowed.includes(fam)) shownWrong.add(fam);
          }
        }
        t.clips++;
        if (shownWrong.size > 0) t.anyShown++;
        for (const fam of shownWrong) t.shownClips[fam] = (t.shownClips[fam] ?? 0) + 1;
      }
    }
  }
  if ((i + 1) % 10 === 0) console.log(`${i + 1} of ${clips.length} clips`);
}

mkdirSync(outDir, { recursive: true });
writeFileSync(
  join(outDir, `phantom-eval-${ear}.json`),
  JSON.stringify(
    {
      ear,
      clips: clips.map((c) => ({
        entry: c.entry,
        file: c.file,
        licence: c.licence,
      })),
      tallies,
    },
    null,
    1,
  ),
);
const pct = (a: number, b: number): string => (b === 0 ? "n/a" : `${Math.round((100 * a) / b)}%`);
const lines = [
  `# Instruments named where they are not playing (${ear})`,
  "",
  `${clips.length} recordings of one sound alone (FSD50K, CC0 and CC BY). "Screen" counts recordings where the steady list showed a family that was not playing; "readings" is the share of half-second readings naming one.`,
  "",
  "| Reading | Steady list | Heard | Recordings | Screen showed something not playing | Readings naming something not playing | Most often shown wrongly |",
  "| --- | --- | --- | --- | --- | --- | --- |",
];
for (const [key, t] of Object.entries(tallies)) {
  const [name, steadyName, condition] = key.split("|");
  const worst = Object.entries(t.shownClips)
    .sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0))
    .slice(0, 4)
    .map(([f, n]) => `${f} ${pct(n ?? 0, t.clips)}`)
    .join(", ");
  lines.push(`| ${name} | ${steadyName} | ${condition} | ${t.clips} | ${pct(t.anyShown, t.clips)} | ${pct(t.rawFrames, t.frames)} | ${worst || "none"} |`);
}
writeFileSync(join(outDir, `phantom-eval-${ear}.md`), lines.join("\n") + "\n");
console.log(lines.join("\n"));
