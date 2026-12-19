/**
 * Measures how well Etí hears the balance on real recordings. Reads a folder fetched by
 * training/scripts/fetch_sources.py (FSD50K clips, CC0 and CC BY only, each clip's licence in
 * sources.json) and writes the results as markdown and JSON. Audio never leaves the folder it is in.
 *
 *   tsx src/balance-eval-cli.ts DATA_DIR OUT_DIR [--trials 60] [--synthetic]
 *
 * Each trial picks one singing clip, one piano or keyboard clip, one bass guitar clip and one drum kit
 * or kick clip, at least 16 s long, from different uploaders where it can, and mixes them as
 * balance-eval.ts describes. The crowd clips are the noise.
 */

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { testing } from "@eti/dsp";
import {
  METHODS,
  PARTS,
  callScores,
  callTable,
  randomGains,
  runTrial,
  summarise,
  syntheticTrial,
  table,
  type Part,
  type Score,
  type TrialInput,
} from "./balance-eval";
import { parseWav, toMono } from "./wav";

interface Clip {
  entry: string;
  file: string;
  licence: string;
  uploader: string;
  title: string;
  url: string;
}

const ENTRIES: Record<Part, string[]> = {
  voice: ["lead-vocal"],
  keys: ["acoustic-piano", "keys"],
  bass: ["electric-bass"],
  drums: ["kit", "kick"],
};
// The app teaches for 8 s (apps/web/src/lib/teach.ts). Here 6 s, so a 16 s clip still leaves 10 s to play
// and five readings: a little harder than the app, never easier.
const MIN_SECONDS = 16;
// Measuring only, nothing here ships: CC BY-SA (from Wikimedia Commons) is allowed for evaluation, never NC.
const MEASURE_LICENCES = ["CC0", "CC-BY", "CC-BY-SA"];
const TEACH_SECONDS = 6;
const MAX_PLAY = 20;

const args = process.argv.slice(2);
const flag = (name: string): string | undefined => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const [dataDir, outDir] = args.filter(
  (a, i) => !a.startsWith("--") && !(args[i - 1] ?? "").startsWith("--"),
);
const trials = Number(flag("--trials") ?? 60);
if (!outDir)
  throw new Error(
    "Usage: balance-eval-cli.ts DATA_DIR OUT_DIR [--trials N] [--synthetic]",
  );

/** Linear resampling to 32 kHz: the analyser's bands stop at 14 kHz, far under where linear interpolation folds anything back. */
function to32k(x: Float32Array, rate: number): Float32Array {
  if (rate === 32000) return x;
  const n = Math.floor((x.length * 32000) / rate);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = (i * rate) / 32000;
    const j = Math.floor(t);
    const f = t - j;
    out[i] = (x[j] ?? 0) * (1 - f) + (x[j + 1] ?? 0) * f;
  }
  return out;
}

const scores: Score[] = [];
const used: Array<{ trial: number; part: Part; clip: Clip; gainDb: number }> =
  [];
mkdirSync(outDir, { recursive: true });

if (args.includes("--synthetic")) {
  for (let t = 0; t < trials; t++) scores.push(...runTrial(syntheticTrial(t)));
} else {
  const sources = JSON.parse(
    readFileSync(join(dataDir as string, "sources.json"), "utf8"),
  ) as Clip[];
  const audio = new Map<string, Float32Array>();
  const load = (c: Clip): Float32Array | null => {
    if (!audio.has(c.file)) {
      try {
        const wav = parseWav(
          new Uint8Array(readFileSync(join(dataDir as string, c.file))),
        );
        audio.set(c.file, to32k(toMono(wav), wav.sampleRate));
      } catch {
        return null;
      }
    }
    return audio.get(c.file) ?? null;
  };
  const pool: Record<Part, Clip[]> = {
    voice: [],
    keys: [],
    bass: [],
    drums: [],
  };
  for (const part of PARTS)
    for (const c of sources.filter(
      (s) =>
        ENTRIES[part].includes(s.entry) && MEASURE_LICENCES.includes(s.licence),
    )) {
      const x = load(c);
      if (x && x.length >= MIN_SECONDS * 32000) pool[part].push(c);
    }
  const crowd = sources
    .filter((s) => s.entry === "crowd")
    .map(load)
    .filter((x): x is Float32Array => x !== null);
  const counts = PARTS.map((p) => `${p} ${pool[p].length}`).join(", ");
  console.log(
    `Clips of at least ${MIN_SECONDS} s: ${counts}; crowd clips ${crowd.length}`,
  );
  if (PARTS.some((p) => pool[p].length === 0))
    throw new Error(`Not enough long clips: ${counts}`);
  const noise = new Float32Array(MAX_PLAY * 32000);
  if (crowd.length > 0) {
    let at = 0;
    for (let i = 0; at < noise.length; i++) {
      const c = crowd[i % crowd.length] as Float32Array;
      noise.set(c.subarray(0, noise.length - at), at);
      at += Math.min(c.length, noise.length - at);
    }
  } else
    noise.set(
      testing.pinkNoise({
        sampleRate: 32000,
        durationSeconds: MAX_PLAY,
        rms: 1,
        seed: 1,
      }),
    );
  for (let t = 0; t < trials; t++) {
    const rng = testing.createRng(1000 + t);
    const pick = {} as Record<Part, Clip>;
    for (const p of PARTS) {
      const others = Object.values(pick).map((c) => c.uploader);
      const fresh = pool[p].filter((c) => !others.includes(c.uploader));
      const from = fresh.length > 0 ? fresh : pool[p];
      pick[p] = from[Math.floor(rng() * from.length)] as Clip;
    }
    const recordings = Object.fromEntries(
      PARTS.map((p) => [p, load(pick[p]) as Float32Array]),
    ) as Record<Part, Float32Array>;
    const shortest =
      Math.min(...PARTS.map((p) => recordings[p].length)) / 32000;
    const gainsDb = randomGains(rng);
    const input: TrialInput = {
      recordings,
      noise,
      sampleRate: 32000,
      gainsDb,
      seed: t,
      teachSeconds: TEACH_SECONDS,
      playSeconds: Math.min(MAX_PLAY, shortest - TEACH_SECONDS),
      rt60: 0.8 + 1.2 * rng(),
      noiseDb: -30 + 10 * rng(),
    };
    scores.push(...runTrial(input));
    for (const p of PARTS)
      used.push({ trial: t, part: p, clip: pick[p], gainDb: gainsDb[p] });
    if ((t + 1) % 10 === 0) console.log(`${t + 1} of ${trials} trials`);
  }
}

const summary = summarise(scores);
const calls = callScores(
  scores.filter((s) => s.method === "app-fine" || s.method === "app-frames"),
);
const md = `# Balance accuracy, ${args.includes("--synthetic") ? "synthetic" : "real recordings"}\n\n${trials} trials, methods ${METHODS.join(", ")}. Error is each part's level against the voice, estimated minus true.\n\n${table(summary)}\n\n## The advice itself\n\nWhen a part reads past where it belongs in a song (10 dB to 1 dB under the voice) by more than the margin, Etí would say to turn it down or bring it up. Right means the part truly was past that edge.\n\n${callTable(calls)}\n`;
writeFileSync(join(outDir, "balance-eval.md"), md);
writeFileSync(
  join(outDir, "balance-eval.json"),
  JSON.stringify(
    {
      summary,
      calls,
      clips: used.map((u) => ({
        trial: u.trial,
        part: u.part,
        gainDb: Number(u.gainDb.toFixed(2)),
        file: u.clip.file,
        licence: u.clip.licence,
        uploader: u.clip.uploader,
        title: u.clip.title,
        url: u.clip.url,
      })),
    },
    null,
    1,
  ),
);
console.log(md);
