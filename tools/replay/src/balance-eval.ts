/**
 * How well Etí hears the balance: each part's level against the main voice, measured against the truth.
 *
 * A trial takes one recording per part (voice, keys, bass, drums), teaches Etí each part from the first
 * stretch of its recording exactly as the Teach flow does (the part alone in the room, then the quiet
 * room), then plays the rest of the recordings together at known gains through a simulated hall with
 * the noise of a crowd under it. Every second from 6 s on, each method gives each part's level against
 * the voice, and the error is that minus the truth. The truth is measured from the time signals of each
 * part as it arrives at the phone, over the same 5 seconds the estimate covers, so no method can see it.
 *
 * Methods:
 *  - shipped: the tracker in packages/engine (one shape per part, the 5 second average spectrum).
 *  - shapes: four shapes per part, each 1 s smoothed frame fitted on its own (packages/dsp shapes.ts).
 *  - shapes-fast: the same, on frames smoothed over 0.1 s instead of 1 s, so a kick, a word or a chord
 *    shows in the frames it happens in instead of being blurred into its neighbours.
 *  - shapes-fast-8: shapes-fast with eight shapes per part, for parts with many registers or vowels.
 *  - fast-beta: shapes-fast fitted with the beta divergence at beta 0.5 instead of 1 (KL). KL lets the
 *    loudest bands decide; at 0.5 a quiet part's own bands count for more, which is where it is told apart.
 *  - fast6, fast6-beta: the same on sixth-octave bands (twice as many), with KL and with beta 0.5.
 *  - app-frames: the tracker in packages/engine with its frame-by-frame method switched on, taught and fed
 *    exactly as the app does it (one frame every 0.1 s, slow and lightly smoothed levels together), so
 *    this row is the code that ships, not a copy of it.
 *  - app-fine: the same tracker with its fine method: the frame-by-frame fit on sixth-octave bands with
 *    the beta divergence at 0.5, fed the fine levels the app's analyser gives from the same FFT.
 */

import {
  createBandAnalyser,
  estimateMix,
  learnShapes,
  SHAPES_FOR_BACKGROUND,
  testing,
} from "@eti/dsp";
import {
  createBalanceTracker,
  teachTemplates,
  type BalanceGroup,
} from "@eti/engine";

export const PARTS = ["voice", "keys", "bass", "drums"] as const;
export type Part = (typeof PARTS)[number];
const GROUP: Record<Part, BalanceGroup> = {
  voice: "main-voice",
  keys: "keys",
  bass: "bass",
  drums: "kit",
};

export const METHODS = [
  "shipped",
  "app-frames",
  "app-fine",
  "shapes",
  "shapes-fast",
  "shapes-fast-8",
  "fast-beta",
  "fast6",
  "fast6-beta",
] as const;
export type Method = (typeof METHODS)[number];

export interface TrialInput {
  /** One recording per part; the first `teachSeconds` teach it, the rest is played. */
  recordings: Record<Part, Float32Array>;
  /** Noise heard under the band (a crowd, the room's hiss), at least as long as the longest recording. */
  noise: Float32Array;
  sampleRate: number;
  /** Each part's level against the voice as it arrives at the phone, in dB. The voice is 0. */
  gainsDb: Record<Part, number>;
  seed: number;
  teachSeconds: number;
  /** Seconds of the mix to play; at most what every recording has left after teaching. */
  playSeconds: number;
  rt60: number;
  /** The noise level against the voice, in dB. */
  noiseDb: number;
}

export interface Score {
  method: Method;
  part: Part;
  /** Estimated minus true level against the voice, in dB, one per scored second. */
  errors: number[];
  estimates: number[];
  truths: number[];
}

const VOICE_DB = -20;
const WINDOW_SECONDS = 5;

/** The analyser the app runs (packages/engine pipeline.ts), with the smoothing given. */
function analyse(
  signal: Float32Array,
  sampleRate: number,
  smoothingSeconds: number,
  perOctave: 3 | 6 = 3,
): number[][] {
  const hop = Math.round(sampleRate * 0.05);
  const analyser = createBandAnalyser({
    sampleRate,
    fftSize: 16384,
    hopSize: hop,
    perOctave,
    minHz: 50,
    maxHz: Math.min(16000, sampleRate / 2 / 1.13),
    smoothingSeconds,
  });
  const frames: number[][] = [];
  for (let at = 0; at + hop <= signal.length; at += hop)
    if (analyser.push(signal.subarray(at, at + hop)))
      frames.push(Array.from(analyser.levelsDb));
  return frames;
}

const powerDb = (x: Float32Array): number => {
  let s = 0;
  for (const v of x) s += v * v;
  return 10 * Math.log10(s / Math.max(1, x.length) + 1e-20);
};

/** Run one trial and score every method on every part but the voice. */
export function runTrial(
  input: TrialInput,
  methods: readonly Method[] = METHODS,
): Score[] {
  const { sampleRate: sr, seed, rt60 } = input;
  const teachN = Math.round(input.teachSeconds * sr);
  const playN = Math.round(input.playSeconds * sr);
  // One seat for each part, the same in the line check and the service.
  const heard = (part: Part, x: Float32Array, i: number): Float32Array =>
    testing.inRoom(x, sr, rt60, 7000 + 10 * seed + i);
  const noiseAt = (n: number, from: number, db: number): Float32Array =>
    testing.atLevel(input.noise.slice(from, from + n), db);

  // Teaching: each part alone at a usual level, with the room's hiss 30 dB under it, then the quiet room.
  const hiss = (n: number, s: number): Float32Array =>
    testing.atLevel(
      testing.pinkNoise({
        sampleRate: sr,
        durationSeconds: n / sr,
        rms: 1,
        seed: s,
      }),
      VOICE_DB - 30,
    );
  const teachFrames: Record<
    "slow" | "fast" | "fast6",
    Record<Part, number[][]>
  > = {
    slow: {} as Record<Part, number[][]>,
    fast: {} as Record<Part, number[][]>,
    fast6: {} as Record<Part, number[][]>,
  };
  const six = methods.some((m) => m.startsWith("fast6") || m === "app-fine");
  PARTS.forEach((part, i) => {
    const solo = testing.atLevel(
      heard(part, input.recordings[part].slice(0, teachN), i),
      VOICE_DB,
    );
    testing.addInto(solo, hiss(solo.length, 900 + seed * 10 + i));
    // The first second is the analyser filling up; the Teach flow drops it the same way.
    teachFrames.slow[part] = analyse(solo, sr, 1).slice(20);
    teachFrames.fast[part] = analyse(solo, sr, 0.1).slice(20);
    teachFrames.fast6[part] = six ? analyse(solo, sr, 0.1, 6).slice(20) : [];
  });
  const quiet = hiss(Math.round(4 * sr), 1900 + seed);
  const quietSlow = analyse(quiet, sr, 1).slice(20);
  const quietFast = analyse(quiet, sr, 0.1).slice(20);
  const quietFast6 = six ? analyse(quiet, sr, 0.1, 6).slice(20) : [];

  // The service: the rest of each recording at its gain, in the same seats, the crowd under it.
  const sources = PARTS.map((part, i) =>
    testing.atLevel(
      heard(part, input.recordings[part].slice(teachN, teachN + playN), i),
      VOICE_DB + input.gainsDb[part],
    ),
  );
  const mix = new Float32Array(playN);
  for (const s of sources) testing.addInto(mix, s);
  testing.addInto(mix, noiseAt(playN, 0, VOICE_DB + input.noiseDb));
  const slow = analyse(mix, sr, 1);
  const fast = analyse(mix, sr, 0.1);
  const fast6 = six ? analyse(mix, sr, 0.1, 6) : [];
  const hop = Math.round(sr * 0.05);
  const perSecond = Math.round(sr / hop);
  const windowFrames = WINDOW_SECONDS * perSecond;

  const truthAt = (frameEnd: number): number[] => {
    const to = (frameEnd + 1) * hop;
    const from = Math.max(0, to - WINDOW_SECONDS * sr);
    const db = sources.map((s) => powerDb(s.subarray(from, to)));
    return db.map((d) => d - (db[0] as number));
  };

  const scores: Score[] = [];
  for (const method of methods)
    for (const part of PARTS)
      if (part !== "voice")
        scores.push({ method, part, errors: [], estimates: [], truths: [] });
  const record = (
    method: Method,
    est: Partial<Record<Part, number>>,
    truth: number[],
  ): void => {
    PARTS.forEach((part, i) => {
      if (part === "voice") return;
      const e = est[part];
      if (e === undefined || !Number.isFinite(e)) return;
      const s = scores.find(
        (x) => x.method === method && x.part === part,
      ) as Score;
      s.estimates.push(e);
      s.truths.push(truth[i] as number);
      s.errors.push(e - (truth[i] as number));
    });
  };

  const tracker = methods.includes("shipped")
    ? createBalanceTracker(
        teachTemplates(
          quietSlow,
          PARTS.map((p) => ({ group: GROUP[p], frames: teachFrames.slow[p] })),
          0,
        ),
      )
    : null;
  // The app hands the tracker one frame every 0.1 s; the analysers here hop every 0.05 s, so every second one.
  const everyOther = (f: number[][]): number[][] =>
    f.filter((_, i) => i % 2 === 1);
  const appFrames = methods.includes("app-frames")
    ? createBalanceTracker(
        teachTemplates(
          everyOther(quietSlow),
          PARTS.map((p) => ({
            group: GROUP[p],
            frames: everyOther(teachFrames.slow[p]),
          })),
          0,
          {
            silenceFrames: everyOther(quietFast),
            taught: PARTS.map((p) => ({
              group: GROUP[p],
              frames: everyOther(teachFrames.fast[p]),
            })),
          },
        ),
        { method: "frames" },
      )
    : null;
  if (appFrames !== null && appFrames.method() !== "frames")
    throw new Error(
      "The frame-by-frame method did not switch on: the taught templates lack shapes",
    );
  const appFine = methods.includes("app-fine")
    ? createBalanceTracker(
        teachTemplates(
          everyOther(quietSlow),
          PARTS.map((p) => ({
            group: GROUP[p],
            frames: everyOther(teachFrames.slow[p]),
          })),
          0,
          {
            silenceFrames: everyOther(quietFast),
            taught: PARTS.map((p) => ({
              group: GROUP[p],
              frames: everyOther(teachFrames.fast[p]),
            })),
          },
          {
            silenceFrames: everyOther(quietFast6),
            taught: PARTS.map((p) => ({
              group: GROUP[p],
              frames: everyOther(teachFrames.fast6[p]),
            })),
          },
        ),
        { method: "fine" },
      )
    : null;
  if (appFine !== null && appFine.method() !== "fine")
    throw new Error(
      "The fine method did not switch on: the taught templates lack fine shapes",
    );
  const shapesSlow = methods.includes("shapes")
    ? {
        inputs: PARTS.map((p) => ({
          shapes: learnShapes(teachFrames.slow[p]),
        })),
        background: learnShapes(quietSlow, { k: SHAPES_FOR_BACKGROUND }),
      }
    : null;
  const shapesFast = methods.includes("shapes-fast")
    ? {
        inputs: PARTS.map((p) => ({
          shapes: learnShapes(teachFrames.fast[p]),
        })),
        background: learnShapes(quietFast, { k: SHAPES_FOR_BACKGROUND }),
      }
    : null;
  const shapesFast8 = methods.includes("shapes-fast-8")
    ? {
        inputs: PARTS.map((p) => ({
          shapes: learnShapes(teachFrames.fast[p], { k: 8 }),
        })),
        background: learnShapes(quietFast, { k: SHAPES_FOR_BACKGROUND }),
      }
    : null;

  const fastBeta = methods.includes("fast-beta")
    ? {
        inputs: PARTS.map((p) => learnShapes(teachFrames.fast[p])),
        background: learnShapes(quietFast, { k: SHAPES_FOR_BACKGROUND }),
      }
    : null;
  const six1 = six
    ? {
        inputs: PARTS.map((p) => learnShapes(teachFrames.fast6[p])),
        background: learnShapes(quietFast6, { k: SHAPES_FOR_BACKGROUND }),
      }
    : null;
  const asRel = (db: number[]): Partial<Record<Part, number>> =>
    Object.fromEntries(
      PARTS.map((p, i) => [p, (db[i] as number) - (db[0] as number)]),
    );

  // Frames line up between the analysers: same hop, same start.
  const frames = Math.min(slow.length, fast.length);
  for (let k = 0; k < frames; k++) {
    const shipped =
      tracker?.update(k * 0.05, slow[k] as number[], "worship", null) ?? null;
    const app =
      appFrames !== null && k % 2 === 1
        ? appFrames.update(
            k * 0.05,
            slow[k] as number[],
            "worship",
            null,
            fast[k] as number[],
          )
        : null;
    const appF =
      appFine !== null && k % 2 === 1
        ? appFine.update(
            k * 0.05,
            slow[k] as number[],
            "worship",
            null,
            fast[k] as number[],
            fast6[k] as number[],
          )
        : null;
    // Scored once a second, from 6 seconds in, as the app updates.
    if (k < 6 * perSecond || (k + 1) % perSecond !== 0) continue;
    const truth = truthAt(k);
    if (shipped)
      record(
        "shipped",
        Object.fromEntries(PARTS.map((p) => [p, shipped.relativeDb[GROUP[p]]])),
        truth,
      );
    if (app)
      record(
        "app-frames",
        Object.fromEntries(PARTS.map((p) => [p, app.relativeDb[GROUP[p]]])),
        truth,
      );
    if (appF)
      record(
        "app-fine",
        Object.fromEntries(PARTS.map((p) => [p, appF.relativeDb[GROUP[p]]])),
        truth,
      );
    if (shapesSlow) {
      const est = estimateMix(
        slow.slice(k - windowFrames + 1, k + 1),
        shapesSlow.inputs,
        shapesSlow.background,
        0,
        { iterations: 100 },
      );
      record(
        "shapes",
        Object.fromEntries(PARTS.map((p, i) => [p, est.relativeDb[i]])),
        truth,
      );
    }
    if (shapesFast) {
      const est = estimateMix(
        fast.slice(k - windowFrames + 1, k + 1),
        shapesFast.inputs,
        shapesFast.background,
        0,
        { iterations: 100 },
      );
      record(
        "shapes-fast",
        Object.fromEntries(PARTS.map((p, i) => [p, est.relativeDb[i]])),
        truth,
      );
    }
    if (shapesFast8) {
      const est = estimateMix(
        fast.slice(k - windowFrames + 1, k + 1),
        shapesFast8.inputs,
        shapesFast8.background,
        0,
        { iterations: 100 },
      );
      record(
        "shapes-fast-8",
        Object.fromEntries(PARTS.map((p, i) => [p, est.relativeDb[i]])),
        truth,
      );
    }
    if (fastBeta)
      record(
        "fast-beta",
        asRel(
          fitFrames(
            fast.slice(k - windowFrames + 1, k + 1),
            fastBeta.inputs,
            fastBeta.background,
            0.5,
            30,
          ),
        ),
        truth,
      );
    if (six1 && methods.includes("fast6"))
      record(
        "fast6",
        asRel(
          fitFrames(
            fast6.slice(k - windowFrames + 1, k + 1),
            six1.inputs,
            six1.background,
            1,
            30,
          ),
        ),
        truth,
      );
    if (six1 && methods.includes("fast6-beta"))
      record(
        "fast6-beta",
        asRel(
          fitFrames(
            fast6.slice(k - windowFrames + 1, k + 1),
            six1.inputs,
            six1.background,
            0.5,
            30,
          ),
        ),
        truth,
      );
  }
  return scores;
}

/**
 * Per-frame fit with fixed shapes by multiplicative updates on the beta divergence, warm started from the
 * last frame, the weights of each part's shapes added over the window. Beta 1 is KL.
 */
export function fitFrames(
  framesDb: ReadonlyArray<readonly number[]>,
  inputs: ReadonlyArray<ReadonlyArray<readonly number[]>>,
  background: ReadonlyArray<readonly number[]>,
  beta: number,
  iterations: number,
): number[] {
  const shapes: Array<readonly number[]> = [];
  const owner: number[] = [];
  inputs.forEach((list, i) =>
    list.forEach((sh) => (shapes.push(sh), owner.push(i))),
  );
  background.forEach((sh) => (shapes.push(sh), owner.push(-1)));
  const n = shapes.length;
  const bands = framesDb[0]?.length ?? 0;
  const totals = new Array<number>(inputs.length).fill(0);
  let h: number[] | null = null;
  const model = new Array<number>(bands).fill(0);
  for (const f of framesDb) {
    const v = f.map((db) => (Number.isFinite(db) ? 10 ** (db / 10) : 0));
    const sum = v.reduce((a, b) => a + b, 0);
    if (!(sum > 0)) continue;
    const cur: number[] = h
      ? h.map((x) => Math.max(x, sum * 1e-6))
      : new Array<number>(n).fill(sum / n);
    for (let it = 0; it < iterations; it++) {
      for (let b = 0; b < bands; b++) {
        let m = 1e-20;
        for (let j = 0; j < n; j++)
          m +=
            (cur[j] as number) *
            ((shapes[j] as readonly number[])[b] as number);
        model[b] = m;
      }
      for (let j = 0; j < n; j++) {
        const w = shapes[j] as readonly number[];
        let num = 0;
        let den = 0;
        for (let b = 0; b < bands; b++) {
          const m = model[b] as number;
          num += (w[b] as number) * (v[b] as number) * m ** (beta - 2);
          den += (w[b] as number) * m ** (beta - 1);
        }
        cur[j] = (cur[j] as number) * (den > 0 ? num / den : 1);
      }
    }
    h = cur;
    cur.forEach((x, j) => {
      const o = owner[j] as number;
      if (o >= 0) totals[o] = (totals[o] as number) + x;
    });
  }
  return totals.map((t) => 10 * Math.log10(t + 1e-30));
}

export interface Summary {
  method: Method;
  part: Part;
  n: number;
  /** Median of the absolute error, dB: how far off a typical reading is. */
  medianAbs: number;
  /** 90th percentile of the absolute error, dB: how far off the worst tenth of readings are. */
  p90Abs: number;
  /** Mean signed error, dB: a steady lean one way. */
  bias: number;
  /** Standard deviation of the error, dB: how much readings scatter around their own lean. */
  spread: number;
  /** Share of readings within 3 dB of the truth. */
  within3: number;
  /** Correlation of the estimates with the truth across all readings. */
  r: number;
}

const quantile = (xs: number[], q: number): number => {
  if (xs.length === 0) return Number.NaN;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(q * s.length))] as number;
};

export function summarise(scores: readonly Score[]): Summary[] {
  const out: Summary[] = [];
  for (const method of METHODS)
    for (const part of PARTS) {
      if (part === "voice") continue;
      const mine = scores.filter((s) => s.method === method && s.part === part);
      if (mine.length === 0) continue;
      const errors = mine.flatMap((s) => s.errors);
      const est = mine.flatMap((s) => s.estimates);
      const tru = mine.flatMap((s) => s.truths);
      const n = errors.length;
      const abs = errors.map(Math.abs);
      const bias = errors.reduce((a, b) => a + b, 0) / Math.max(1, n);
      const spread = Math.sqrt(
        errors.reduce((a, e) => a + (e - bias) ** 2, 0) / Math.max(1, n),
      );
      const me = est.reduce((a, b) => a + b, 0) / Math.max(1, n);
      const mt = tru.reduce((a, b) => a + b, 0) / Math.max(1, n);
      let cov = 0;
      let ve = 0;
      let vt = 0;
      for (let i = 0; i < n; i++) {
        cov += ((est[i] as number) - me) * ((tru[i] as number) - mt);
        ve += ((est[i] as number) - me) ** 2;
        vt += ((tru[i] as number) - mt) ** 2;
      }
      out.push({
        method,
        part,
        n,
        medianAbs: quantile(abs, 0.5),
        p90Abs: quantile(abs, 0.9),
        bias,
        spread,
        within3: n === 0 ? 0 : abs.filter((e) => e <= 3).length / n,
        r: ve > 0 && vt > 0 ? cov / Math.sqrt(ve * vt) : Number.NaN,
      });
    }
  return out;
}

export function table(summary: readonly Summary[]): string {
  const f = (x: number): string => (Number.isFinite(x) ? x.toFixed(1) : "-");
  const lines = [
    "| Method | Part | Readings | Median error | 90% of readings within | Lean | Scatter | Within 3 dB | Correlation |",
    "| --- | --- | --- | --- | --- | --- | --- | --- | --- |",
  ];
  for (const s of summary)
    lines.push(
      `| ${s.method} | ${s.part} | ${s.n} | ${f(s.medianAbs)} dB | ${f(s.p90Abs)} dB | ${s.bias >= 0 ? "+" : ""}${f(s.bias)} dB | ${f(s.spread)} dB | ${(100 * s.within3).toFixed(0)}% | ${Number.isFinite(s.r) ? s.r.toFixed(2) : "-"} |`,
    );
  return lines.join("\n");
}

/** Gains a band might stand at against the voice: the keys and bass from 15 dB under to 5 over, the drums the same. */
export function randomGains(rng: () => number): Record<Part, number> {
  return {
    voice: 0,
    keys: -15 + 20 * rng(),
    bass: -15 + 20 * rng(),
    drums: -15 + 20 * rng(),
  };
}

/** Synthetic recordings from packages/dsp testing, for checking the harness without any downloaded audio. */
export function syntheticTrial(
  seed: number,
  sampleRate = 32000,
  seconds = 30,
): TrialInput {
  const take = (s: number) => ({ sampleRate, seconds, seed: s });
  const rng = testing.createRng(seed + 1);
  return {
    recordings: {
      voice: testing.voice(take(100 * seed)),
      keys: testing.keys(take(100 * seed + 1), "piano"),
      bass: testing.bass(take(100 * seed + 2)),
      drums: testing.kick(take(100 * seed + 3)),
    },
    noise: testing.pinkNoise({
      sampleRate,
      durationSeconds: seconds,
      rms: 1,
      seed: 3000 + seed,
    }),
    sampleRate,
    gainsDb: randomGains(rng),
    seed,
    teachSeconds: 10,
    playSeconds: seconds - 10,
    rt60: 1.2,
    noiseDb: -25,
  };
}

/** Where a band part should sit against the voice in a song (packages/engine/src/targets.ts, BAND_MUSIC). */
export const MUSIC_RANGE = { low: -10, high: -1 } as const;
/** How far past the range a reading must go before Etí says so, the margins measured. */
export const CALL_MARGINS = [2, 4, 6, 8] as const;

export interface CallScore {
  method: Method;
  part: Part;
  margin: number;
  /** "Turn it down" calls: readings over the top of the range by more than the margin. */
  loudCalls: number;
  /** Of those, how many were truly over the top of the range. */
  loudRight: number;
  /** "Bring it up" calls, under the bottom by more than the margin. */
  quietCalls: number;
  quietRight: number;
  /** Readings that were truly out of range one way or the other, and how many got the right call. */
  trulyOut: number;
  caught: number;
}

/**
 * The precision of the advice itself, not of the level: when Etí would say "turn the keys down", how often
 * the keys really were over where they belong, and the same for "bring it up". A call is right when the true
 * level is past the same edge of the range (Daniel wants clear calls, 19 Dec 2026).
 */
export function callScores(scores: readonly Score[]): CallScore[] {
  const out: CallScore[] = [];
  for (const method of METHODS)
    for (const part of PARTS) {
      if (part === "voice") continue;
      const mine = scores.filter((s) => s.method === method && s.part === part);
      if (mine.length === 0) continue;
      const est = mine.flatMap((s) => s.estimates);
      const tru = mine.flatMap((s) => s.truths);
      for (const margin of CALL_MARGINS) {
        const c: CallScore = {
          method,
          part,
          margin,
          loudCalls: 0,
          loudRight: 0,
          quietCalls: 0,
          quietRight: 0,
          trulyOut: 0,
          caught: 0,
        };
        for (let i = 0; i < est.length; i++) {
          const e = est[i] as number;
          const t = tru[i] as number;
          const loud = e > MUSIC_RANGE.high + margin;
          const quiet = e < MUSIC_RANGE.low - margin;
          if (loud) c.loudCalls++;
          if (loud && t > MUSIC_RANGE.high) c.loudRight++;
          if (quiet) c.quietCalls++;
          if (quiet && t < MUSIC_RANGE.low) c.quietRight++;
          if (t > MUSIC_RANGE.high || t < MUSIC_RANGE.low) {
            c.trulyOut++;
            if (
              (t > MUSIC_RANGE.high && loud) ||
              (t < MUSIC_RANGE.low && quiet)
            )
              c.caught++;
          }
        }
        out.push(c);
      }
    }
  return out;
}

export function callTable(calls: readonly CallScore[]): string {
  const pct = (a: number, b: number): string =>
    b === 0 ? "-" : `${Math.round((100 * a) / b)}% of ${b}`;
  const lines = [
    "| Method | Part | Margin | Turn it down, right | Bring it up, right | Truly out of place, caught |",
    "| --- | --- | --- | --- | --- | --- |",
  ];
  for (const c of calls)
    lines.push(
      `| ${c.method} | ${c.part} | ${c.margin} dB | ${pct(c.loudRight, c.loudCalls)} | ${pct(c.quietRight, c.quietCalls)} | ${pct(c.caught, c.trulyOut)} |`,
    );
  return lines.join("\n");
}
