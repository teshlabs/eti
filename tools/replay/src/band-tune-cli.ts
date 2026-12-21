import { readFileSync, writeFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { atDepth, createDepthSmoother, createSteadyHearing, gateFrame, instrumentNode, withMusic, type ActivityReading, type FamilyId, type InstrumentDetection, type InstrumentFrame, type MlpHead } from "@eti/ml";

/**
 * Chooses which entries the band head takes over, and from what probability, on half of the solo
 * recordings, and checks the choice on the other half. The rule is Daniel's: name more of what plays,
 * never name more of what does not. An entry is taken only at a bar where, on the tuning half, no family
 * is shown wrongly on more recordings than round 5 already shows it, and the band is named on more.
 *
 * Reads the dump band-dump-cli.ts writes, and runs the phone's path after the church head offline:
 * withMusic, the depth smoother, the room gate and the steady list. (The talking-drum check is left out;
 * it is the same with or without the band head.)
 *
 * Usage: tsx src/band-tune-cli.ts DUMP.json.gz OUT.json [--slack N] [--head NAME]
 */

interface DumpFrame {
  t: number;
  raw: InstrumentFrame;
  probs: Record<string, number>;
  heads?: Record<string, Record<string, number>>;
  act: ActivityReading;
  real: string[];
}
interface DumpClip {
  entry: string;
  file: string;
  licence: string;
  heard: Record<string, DumpFrame[]>;
}

/** What may be named on a clip of each entry: a crowd is voices and "crowd", hands are "clapping". */
const ALLOWED: Record<string, readonly FamilyId[]> = {
  "lead-vocal": ["voices"],
  speech: ["voices"],
  "acoustic-piano": ["keys"],
  keys: ["keys"],
  organ: ["keys"],
  "acoustic-guitar": ["guitars"],
  "electric-guitar": ["guitars"],
  "electric-bass": ["bass"],
  trumpet: ["horns"],
  horns: ["horns"],
  woodwind: ["woodwind"],
  strings: ["strings"],
  kit: ["drums", "percussion"],
  crowd: ["voices", "other"],
  clapping: ["other", "percussion"],
};
/** The band head entries that may be taken, as in band_head.py's BAND list. */
const CANDIDATES = ["acoustic-piano", "organ", "keys", "guitars", "bass", "saxophone", "trumpet", "trombone", "horns", "flute", "clarinet", "woodwind", "violin", "cello", "strings", "drums", "cymbals", "voices"];
const GRID = [0.3, 0.4, 0.5, 0.6, 0.65, 0.7, 0.75, 0.8, 0.85, 0.9, 0.93, 0.95, 0.97, 0.99];
const SETTLE_SECONDS = 3;

const args = process.argv.slice(2);
const [dumpPath, outPath] = args.filter((a, i) => !a.startsWith("--") && !(args[i - 1] ?? "").startsWith("--"));
if (!dumpPath || !outPath) throw new Error("Usage: band-tune-cli.ts DUMP.json.gz OUT.json [--slack N]");
const slackAt = args.indexOf("--slack");
// Wrong names a take may add over round 5 on the tuning half, counted in recording-hearings, for noise.
const slack = slackAt >= 0 ? Number(args[slackAt + 1]) : 0;
const headAt = args.indexOf("--head");
const headName = headAt >= 0 ? args[headAt + 1] : undefined;

const dump = JSON.parse(gunzipSync(readFileSync(dumpPath)).toString("utf8")) as { ear: string; clips: DumpClip[] };
const byEntry = new Map<string, number>();
// Even-numbered recordings of each entry tune, odd-numbered ones check.
const split = dump.clips.map((c) => {
  const n = byEntry.get(c.entry) ?? 0;
  byEntry.set(c.entry, n + 1);
  return n % 2 === 0 ? "tune" : "check";
});

type Takes = Record<string, number>;
interface Score {
  hearings: number;
  /** Recording-hearings where each family was shown though it was not playing. */
  wrong: Partial<Record<FamilyId, number>>;
  anyWrong: number;
  /** Per entry: hearings where what plays was shown, and hearings. */
  named: Record<string, [number, number]>;
  namedAll: number;
}

function asHead(takes: Takes): MlpHead {
  // withMusic reads only the takes and their thresholds.
  return { meta: { takes: Object.keys(takes), thresholds: takes } } as unknown as MlpHead;
}

function shownFamilies(frames: readonly DumpFrame[], takes: Takes): Set<FamilyId> {
  const head = Object.keys(takes).length > 0 ? asHead(takes) : null;
  const smoother = createDepthSmoother(3);
  const steady = createSteadyHearing();
  let shownIds = new Set<string>();
  const families = new Set<FamilyId>();
  for (const f of frames) {
    const raw = head ? withMusic(f.raw, (headName ? f.heads?.[headName] : undefined) ?? f.probs, head) : f.raw;
    // The fused reader's depth smoother, as createFusedReader runs it after withMusic.
    const seen = new Set<string>();
    const shown = new Map<string, InstrumentDetection>();
    for (const d of raw.playing) {
      seen.add(d.id);
      const depth = smoother.update(d.id, d.depth);
      const out = depth === null ? d : atDepth(d, depth);
      if ((shown.get(out.id)?.confidence ?? -1) < out.confidence) shown.set(out.id, out);
    }
    for (const id of shownIds) if (!seen.has(id)) smoother.update(id, null);
    shownIds = seen;
    const frame = gateFrame({ ...raw, playing: [...shown.values()] }, f.act);
    const list = steady.update(frame);
    if (f.t < SETTLE_SECONDS) continue;
    for (const d of list.playing) families.add(instrumentNode(d.id)?.family ?? "other");
  }
  return families;
}

function score(takes: Takes, part: "tune" | "check"): Score {
  const s: Score = { hearings: 0, wrong: {}, anyWrong: 0, named: {}, namedAll: 0 };
  for (const [i, clip] of dump.clips.entries()) {
    if (split[i] !== part) continue;
    const allowed = ALLOWED[clip.entry] ?? [];
    for (const frames of Object.values(clip.heard)) {
      const fams = shownFamilies(frames, takes);
      s.hearings++;
      let any = false;
      let named = false;
      for (const fam of fams) {
        if (allowed.includes(fam)) named = true;
        else {
          s.wrong[fam] = (s.wrong[fam] ?? 0) + 1;
          any = true;
        }
      }
      if (any) s.anyWrong++;
      if (!["crowd", "clapping", "speech"].includes(clip.entry)) {
        const e = (s.named[clip.entry] ??= [0, 0]);
        e[1]++;
        if (named) {
          e[0]++;
          s.namedAll++;
        }
      }
    }
  }
  return s;
}

// The offline path must agree with what round 5 put in its frames on the phone path, or nothing here holds.
{
  let same = 0;
  let all = 0;
  for (const clip of dump.clips)
    for (const frames of Object.values(clip.heard)) {
      const smoother = createDepthSmoother(3);
      let shownIds = new Set<string>();
      for (const f of frames) {
        const seen = new Set<string>();
        const shown = new Map<string, InstrumentDetection>();
        for (const d of f.raw.playing) {
          seen.add(d.id);
          const depth = smoother.update(d.id, d.depth);
          const out = depth === null ? d : atDepth(d, depth);
          if ((shown.get(out.id)?.confidence ?? -1) < out.confidence) shown.set(out.id, out);
        }
        for (const id of shownIds) if (!seen.has(id)) smoother.update(id, null);
        shownIds = seen;
        const ids = gateFrame({ ...f.raw, playing: [...shown.values()] }, f.act).playing.map((d) => d.id).sort().join(",");
        all++;
        if (ids === [...f.real].sort().join(",")) same++;
      }
    }
  console.log(`offline round 5 matches the phone path on ${same} of ${all} half-seconds`);
}

const base = score({}, "tune");
const familyOf = (id: string): FamilyId => instrumentNode(id)?.family ?? "other";
// A take may not show its own family wrongly more often than round 5 does, nor any other family.
const fits = (s: Score): boolean => (Object.keys({ ...base.wrong, ...s.wrong }) as FamilyId[]).every((f) => (s.wrong[f] ?? 0) <= (base.wrong[f] ?? 0) + slack);

const accepted: Takes = {};
let current = base;
const log: string[] = [];
for (let pass = 0; pass < 2; pass++) {
  for (const id of CANDIDATES) {
    if (!instrumentNode(id)) continue;
    let best: { t: number | null; s: Score } = { t: accepted[id] ?? null, s: current };
    const without = { ...accepted };
    delete without[id];
    for (const t of [null, ...GRID]) {
      const trial = t === null ? without : { ...without, [id]: t };
      const s = score(trial, "tune");
      if (!fits(s)) continue;
      // More of the band named; on a tie, fewer wrong names; on a tie, the higher bar.
      const better = s.namedAll > best.s.namedAll || (s.namedAll === best.s.namedAll && s.anyWrong < best.s.anyWrong);
      if (better) best = { t, s };
    }
    if (best.t === null) delete accepted[id];
    else accepted[id] = best.t;
    current = best.s;
    log.push(`pass ${pass + 1} ${id} (${familyOf(id)}): ${best.t ?? "not taken"}; named ${current.namedAll}, any wrong ${current.anyWrong}`);
    console.log(log[log.length - 1]);
  }
}

const result = {
  ear: dump.ear,
  slack,
  takes: accepted,
  tune: { round5: base, chosen: current },
  check: { round5: score({}, "check"), chosen: score(accepted, "check") },
  log,
};
writeFileSync(outPath, JSON.stringify(result, null, 1));
const pct = (a: number, b: number): string => (b === 0 ? "n/a" : `${Math.round((100 * a) / b)}%`);
for (const part of ["tune", "check"] as const) {
  for (const name of ["round5", "chosen"] as const) {
    const s = result[part][name];
    console.log(`${part} ${name}: named ${pct(s.namedAll, Object.values(s.named).reduce((a, [, b]) => a + b, 0))}, any wrong ${pct(s.anyWrong, s.hearings)}; wrong ${JSON.stringify(s.wrong)}; ${Object.entries(s.named).map(([e, [a, b]]) => `${e} ${pct(a, b)}`).join(", ")}`);
  }
}
