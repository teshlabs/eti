import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { HEAD_NEEDS_SUPPORT, createContext, entryScores, mlpProbabilities, readHeaded, rulesSupport, type ActivityReading, type InstrumentFrame } from "@eti/ml";
import { hear, loadHead, loadHearing, type Ear } from "./hears";
import { CONDITIONS, heardUnder, type Condition } from "./moment-eval";
import { parseWav, toMono } from "./wav";

/**
 * Hears each solo recording once, the way round 5 does on the phone, and keeps what any music head
 * would need to be tried on it later: the church head's own reading before the depth smoother, the band
 * head's probability for every entry it knows, and the room activity the gate reads. Thresholds and
 * takes can then be chosen and checked offline in seconds (band-tune.ts), instead of hearing every clip
 * again for every candidate. Clips are FSD50K (CC0 and CC BY), fetched with their licences.
 *
 * Usage: tsx src/band-dump-cli.ts DATA_DIR OUT_DIR [--ear mn10|yamnet] [--per-entry N] [--heads band-head,band-head-b]
 */

interface Clip {
  entry: string;
  file: string;
  licence: string;
}

const ENTRIES = ["lead-vocal", "speech", "acoustic-piano", "keys", "organ", "acoustic-guitar", "electric-guitar", "electric-bass", "trumpet", "horns", "woodwind", "strings", "kit", "crowd", "clapping"];
const MEASURE_LICENCES = ["CC0", "CC-BY", "CC-BY-SA"];

const args = process.argv.slice(2);
const flag = (name: string): string | undefined => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const [dataDir, outDir] = args.filter((a, i) => !a.startsWith("--") && !(args[i - 1] ?? "").startsWith("--"));
if (!dataDir || !outDir) throw new Error("Usage: band-dump-cli.ts DATA_DIR OUT_DIR [--ear mn10|yamnet] [--per-entry N]");
const ear = (flag("--ear") ?? "mn10") as Ear;
const perEntry = Number(flag("--per-entry") ?? 30);

const sources = JSON.parse(readFileSync(join(dataDir, "sources.json"), "utf8")) as Clip[];
const clips: Clip[] = [];
for (const entry of ENTRIES) clips.push(...sources.filter((s) => s.entry === entry && MEASURE_LICENCES.includes(s.licence)).slice(0, perEntry));
console.log(`${clips.length} clips`);

const plain = await loadHearing(ear, { music: false });
// Every band head named with --heads is heard on the same frames, so two trainings can be compared on one hearing.
const headNames = (flag("--heads") ?? "band-head").split(",");
const bands = headNames.map((name) => ({ name, head: loadHead(ear === "mn10" ? `${name}.json` : `${name}-yamnet.json`) }));
const round = (x: number): number => Math.round(x * 1e4) / 1e4;

interface DumpFrame {
  t: number;
  /** The church head's reading before the depth smoother, as withMusic receives it on the phone. */
  raw: InstrumentFrame;
  /** The first head's probabilities, and every head's by name. */
  probs: Record<string, number>;
  heads: Record<string, Record<string, number>>;
  act: ActivityReading;
  /** What round 5 itself put in the frame, after smoother, physics and gate: a check on the offline path. */
  real: string[];
}

const out: Array<{ entry: string; file: string; licence: string; heard: Record<string, DumpFrame[]> }> = [];
const levels: Array<[string, number]> = [["near", -6], ["far", -36]];
const atPeak = (x: Float32Array, db: number): Float32Array => {
  let peak = 0;
  for (const v of x) peak = Math.max(peak, Math.abs(v));
  const g = 10 ** (db / 20) / Math.max(1e-9, peak);
  return x.map((v) => v * g);
};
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
  const heard: Record<string, DumpFrame[]> = {};
  for (const condition of (CONDITIONS as readonly Condition[]).filter((c) => c !== "recorded")) {
    for (const [levelName, db] of levels) {
      const audio = atPeak(heardUnder(condition, samples, rate, 2000 + i), db);
      const frames = await hear(plain, audio, rate, { levelMatch: true });
      // The same support bookkeeping createFusedReader keeps, so readHeaded sees what it sees on the phone.
      const supportLeft = new Map<string, number>();
      const churchContext = createContext(plain.head.meta.embedding, plain.head.meta.context);
      const bandContexts = bands.map((b) => createContext(b.head.meta.embedding, b.head.meta.context));
      heard[`${condition} ${levelName}`] = frames.map((f) => {
        const scores = f.recog.scores;
        const evidence = entryScores(scores);
        for (const id of Object.keys(HEAD_NEEDS_SUPPORT)) {
          if (rulesSupport(id, evidence, plain.calibration)) supportLeft.set(id, 3);
          else supportLeft.set(id, Math.max(0, (supportLeft.get(id) ?? 0) - 1));
        }
        const recent = new Set([...supportLeft].filter(([, n]) => n > 0).map(([id]) => id));
        const raw = readHeaded(scores, mlpProbabilities(plain.head, churchContext.next(f.recog.headInput)), f.timeSeconds, plain.calibration, plain.head, recent);
        const heads = Object.fromEntries(
          bands.map((b, k) => [b.name, Object.fromEntries(Object.entries(mlpProbabilities(b.head, (bandContexts[k] as ReturnType<typeof createContext>).next(f.recog.headInput))).map(([id, v]) => [id, round(v)]))]),
        );
        return { t: f.timeSeconds, raw, probs: heads[headNames[0] as string] as Record<string, number>, heads, act: f.recog.activity, real: f.frame.playing.map((d) => d.id) };
      });
    }
  }
  out.push({ ...clip, heard });
  if ((i + 1) % 10 === 0) console.log(`${i + 1} of ${clips.length} clips`);
}

mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, `band-dump-${ear}.json.gz`), gzipSync(JSON.stringify({ ear, clips: out })));
console.log(`wrote ${out.length} clips`);
