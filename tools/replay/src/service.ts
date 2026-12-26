import RING_MODEL from "../../../packages/dsp/src/feedback/ring-model.json";
import { createBiquad, createFft, highpassSection, testing, type Biquad } from "@eti/dsp";
import {
  buildReport,
  createAnalysisPipeline,
  createDecider,
  createProgramGate,
  createServiceLog,
  createSituationBuilder,
  type DecisionState,
  type ServiceReport,
  type ServiceSnapshot,
} from "@eti/engine";
import { getProfile } from "@eti/mixers";
import type { Moment } from "@eti/ml";

/**
 * Replays a whole service, scene by scene, through the same chain the phone runs: the analysis
 * pipeline, the situation builder, the decision layer, the service log and the report. The audio is
 * synthetic with levels known in advance, so the report can be checked against what was put in.
 *
 * Moments are scripted here because the recogniser runs in a browser worker. A scripted volunteer
 * taps "I did it" a few seconds after the first piece of advice appears, and the next scene says
 * what the room did in answer, so Helped, No change and Worse can each be played out.
 */

export interface Scene {
  /** Seconds this scene lasts. */
  seconds: number;
  moment: Moment;
  /** Level of the noise bed, dB(A) as the phone would read it. */
  db: number;
  /** An 80 Hz hum on top, in dB above the bed, to make the room boomy. */
  boomDb?: number;
  /** A tone that grows until it rings, starting this many seconds into the scene. */
  ringAt?: number;
  ringHz?: number;
  /** A short loud burst of low sound, like a drum fill or one big note: seconds in, how long, and how far above the bed. */
  burst?: { at: number; seconds: number; boomDb: number };
  /** The level rises and falls this many dB either side, once every ten seconds and smoothly (a faster or stepped swing reads as kick hits in the bass meter), like a speaker who comes close to the mic and pulls away. */
  swingDb?: number;
  /** A voice is speaking, as the recogniser would say. */
  speech?: boolean;
}

export interface ServiceScript {
  /**
   * Seconds of the empty room the phone listened to before the service began, at `roomDb`. The program gate
   * judges music against how quiet this room gets, so it needs to have heard the room first, as it does on a
   * real Sunday while the volunteer sets up. Not part of the service log. Default 30.
   */
  roomSeconds?: number;
  roomDb?: number;
  scenes: Scene[];
  /** After the first piece of advice shows, how many seconds the volunteer takes to do it. */
  volunteerDelaySeconds: number;
  /** Replaces the boom of every later scene once the volunteer has made a change (the room's answer). */
  boomAfterFix?: number | null;
  /** Seconds of audio at which the engine is restarted, as after a crash: new meters, new advice, the same service log. */
  restartAt?: number;
  /** Share of the day's hearing limit already used when the service starts. */
  startDose?: number;
  /** After the volunteer's change, every later scene is this many dB quieter, as when the main is turned down. */
  levelAfterFixDb?: number;
  /** After the volunteer's change the swing of every later scene becomes this many dB (null for none), as when a compressor is switched on. */
  swingAfterFix?: number | null;
}

export interface ServiceRun {
  snapshot: ServiceSnapshot;
  report: ServiceReport;
  /** Every card the decision layer showed, in order, with when. */
  advice: Array<{ t: number; problemId: string; instruction: string }>;
  finalDecision: DecisionState;
  /** Seconds of audio when the scripted volunteer tapped "I did it", or null if they never did. */
  didItAt: number | null;
  audioSeconds: number;
  elapsedSeconds: number;
}

const SAMPLE_RATE = 24000;
const FRAME_SECONDS = 0.1;
const SWING_PERIOD_SECONDS = 10;
const NOISE_RMS_AT_REFERENCE = 0.05;

function doseFraction(splA: number, seconds: number): number {
  // 85 dB(A) for 8 hours is the whole limit and every 3 dB louder halves the time, as in the app.
  return seconds / (8 * 3600 * Math.pow(2, -(splA - 85) / 3));
}

/**
 * Pink noise with the top rolled off, so the room is balanced against Etí's target curve and a
 * problem only shows when a scene puts one there. Plain pink noise reads as far too bright.
 */
function balancedBed(seconds: number, rms: number, seed: number): Float32Array {
  const bed = testing.pinkNoise({ sampleRate: SAMPLE_RATE, durationSeconds: seconds, rms: 1, seed });
  const a = 1 - Math.exp((-2 * Math.PI * 3000) / SAMPLE_RATE);
  let y = 0;
  let energy = 0;
  for (let i = 0; i < bed.length; i++) {
    y += a * ((bed[i] ?? 0) - y);
    bed[i] = y;
    energy += y * y;
  }
  const scale = rms / Math.sqrt(energy / Math.max(1, bed.length));
  for (let i = 0; i < bed.length; i++) bed[i] = (bed[i] ?? 0) * scale;
  return bed;
}

/**
 * The long-term average speech spectrum (Byrne et al. 1994, Table II, men and women together): third-octave
 * band levels, dB, against the band centres. A speaking scene is noise shaped like it, so its tone reads as
 * a natural voice does, and not like the music-shaped bed.
 */
const LTASS: readonly [number, number][] = [
  [63, 38.6], [80, 43.5], [100, 54.4], [125, 57.7], [160, 56.8], [200, 60.2], [250, 60.3], [315, 59.0], [400, 62.1], [500, 62.1], [630, 60.5], [800, 56.8],
  [1000, 53.7], [1250, 53.0], [1600, 52.0], [2000, 48.7], [2500, 48.1], [3150, 46.8], [4000, 45.6], [5000, 44.5], [6300, 44.3], [8000, 43.7], [10000, 43.4], [12500, 41.3], [16000, 40.7],
];

/** Band level at any frequency, straight between the table's points on a log axis, flat beyond its ends. */
function ltassAt(hz: number): number {
  const first = LTASS[0] as [number, number];
  const last = LTASS[LTASS.length - 1] as [number, number];
  if (hz <= first[0]) return first[1];
  if (hz >= last[0]) return last[1];
  for (let i = 1; i < LTASS.length; i++) {
    const [f1, l1] = LTASS[i] as [number, number];
    const [f0, l0] = LTASS[i - 1] as [number, number];
    if (hz <= f1) return l0 + ((l1 - l0) * Math.log(hz / f0)) / Math.log(f1 / f0);
  }
  return last[1];
}

/** Noise with the speech spectrum, `rms` overall, in blocks of 2^16 samples shaped in the frequency domain. */
function speechBed(seconds: number, rms: number, seed: number): Float32Array {
  const n = Math.round(seconds * SAMPLE_RATE);
  const size = 1 << 16;
  const fft = createFft(size);
  const rng = testing.createRng(seed);
  // A third-octave band's level is its power; its width grows with frequency, so the power per hertz is the
  // band level less 10 log10 of the width.
  const gain = new Float64Array(size / 2 + 1);
  for (let k = 1; k <= size / 2; k++) {
    const hz = (k * SAMPLE_RATE) / size;
    gain[k] = Math.pow(10, (ltassAt(hz) - 10 * Math.log10(0.2316 * hz)) / 20);
  }
  const out = new Float32Array(n);
  for (let start = 0; start < n; start += size) {
    const re = new Float64Array(size);
    const im = new Float64Array(size);
    for (let k = 1; k < size / 2; k++) {
      const a = (gain[k] as number) * testing.gaussian(rng);
      const b = (gain[k] as number) * testing.gaussian(rng);
      re[k] = a;
      im[k] = b;
      re[size - k] = a;
      im[size - k] = -b;
    }
    // Inverse through the forward transform: conj(FFT(conj(X))) / N; the result is real.
    for (let k = 0; k < size; k++) im[k] = -(im[k] as number);
    fft.forward(re, im);
    for (let i = 0; i < size && start + i < n; i++) out[start + i] = (re[i] as number) / size;
  }
  let energy = 0;
  for (const v of out) energy += v * v;
  const scale = rms / Math.sqrt(energy / Math.max(1, n));
  for (let i = 0; i < n; i++) out[i] = (out[i] as number) * scale;
  return out;
}

/** The A-weighted level the pipeline reads for the first 5 s of a signal, dBFS. */
function aLevel(x: Float32Array): number {
  const p = createAnalysisPipeline({ sampleRate: SAMPLE_RATE, ringModel: RING_MODEL });
  p.push(x.subarray(0, Math.min(x.length, 5 * SAMPLE_RATE)));
  return p.frame().level.aSlowDbfs;
}

/** `x` scaled so it reads the same A-weighted level as the music-shaped bed at `rms`, which is what a scene's dB sets. */
function matchA(x: Float32Array, rms: number): Float32Array {
  const gain = Math.pow(10, (aLevel(balancedBed(5, rms, 1)) - aLevel(x)) / 20);
  for (let i = 0; i < x.length; i++) x[i] = (x[i] as number) * gain;
  return x;
}

/**
 * The phone's own small microphone. The scenes are made as a listener in the seat hears them, but the meters
 * hear what a phone does, which is much less deep bass, and the engine adds that back (PHONE_BASS_LOSS_DB in
 * engine tone.ts). A second-order cut at 153 Hz takes 6.85 dB off the bed's Boom zone as the app reads it, the
 * median loss measured on real songs through phones of every low cut; without it every scene reads heavy.
 */
const PHONE_LOW_CUT_HZ = 153;

function createPhone(): Biquad {
  return createBiquad(highpassSection(PHONE_LOW_CUT_HZ, SAMPLE_RATE));
}

/** `x` as the phone hears it, in place. */
function hearByPhone(phone: Biquad, x: Float32Array): Float32Array {
  phone.process(x, x);
  return x;
}

/** The phone's calibration: the offset that makes a reference noise read as `knownDb`, found the way the app does it. */
export function calibrate(knownDb = 80): number {
  const pipeline = createAnalysisPipeline({ sampleRate: SAMPLE_RATE, ringModel: RING_MODEL });
  const noise = hearByPhone(createPhone(), balancedBed(5, NOISE_RMS_AT_REFERENCE, 1));
  pipeline.push(noise);
  return knownDb - pipeline.frame().level.aSlowDbfs;
}

export function runService(script: ServiceScript, offsetDb = calibrate()): ServiceRun {
  const started = performance.now();
  let pipeline = createAnalysisPipeline({ sampleRate: SAMPLE_RATE, ringModel: RING_MODEL });
  // The same phone listens all service long; a restart of the engine does not change the microphone.
  const phone = createPhone();
  let builder = createSituationBuilder();
  let decider = createDecider();
  let gate = createProgramGate();
  const prime = (): void => {
    const seconds = script.roomSeconds ?? 30;
    if (seconds <= 0) return;
    // The empty room, measured by the same pipeline, goes into the gate's floor and nowhere else.
    const quiet = createAnalysisPipeline({ sampleRate: SAMPLE_RATE, ringModel: RING_MODEL });
    const room = hearByPhone(createPhone(), balancedBed(seconds, NOISE_RMS_AT_REFERENCE * Math.pow(10, ((script.roomDb ?? 45) - 80) / 20), 99));
    const step = Math.round(SAMPLE_RATE * FRAME_SECONDS);
    const levels: number[] = [];
    for (let at = 0; at + step <= room.length; at += step) {
      quiet.push(room.subarray(at, at + step));
      const frames = quiet.frame().leqFramesDbfs;
      gate.floor.push(frames, false);
      levels.push(...frames);
    }
    // The soundcheck saves the silence level of the room, and the app seeds the floor with it, so a service that
    // starts loud (or restarts) still knows how quiet this room is. Here it is the 5th percentile of the empty room.
    const sorted = levels.filter(Number.isFinite).sort((a, b) => a - b);
    if (sorted.length > 0) gate.floor.seed(sorted[Math.floor(sorted.length * 0.05)] as number);
  };
  prime();
  let restarted = false;
  let audioT = 0;
  const log = createServiceLog(Date.UTC(2026, 11, 6, 9, 0));
  const profile = getProfile("behringer-xr18");
  if (!profile) throw new Error("profile missing");
  const channels = ["main-voice", "backing", "keys", "snare", "bass", "electric-guitar"].map((role, i) => ({ n: i + 1, role, name: role }));

  // The level of the reference noise reads 80 dB, so a scene at X dB is the reference scaled by (X - 80) dB.
  const referenceDb = 80;
  const gainFor = (db: number): number => Math.pow(10, (db - referenceDb) / 20);

  let decision: DecisionState = decider.state();
  let fixed = false;
  let firstAdviceAt: number | null = null;
  let didItAt: number | null = null;
  const advice: ServiceRun["advice"] = [];
  const shownKeys = new Set<string>();
  let dose = script.startDose ?? 0;
  let t = 0;
  const frameSamples = Math.round(SAMPLE_RATE * FRAME_SECONDS);

  for (const scene of script.scenes) {
    // A speaking scene sounds like speech in its tone; at the same A-weighted level, as the level is what it sets.
    const bed = scene.speech
      ? matchA(speechBed(scene.seconds, NOISE_RMS_AT_REFERENCE * gainFor(scene.db), Math.round(t) + 1), NOISE_RMS_AT_REFERENCE * gainFor(scene.db))
      : balancedBed(scene.seconds, NOISE_RMS_AT_REFERENCE * gainFor(scene.db), Math.round(t) + 1);
    // The hum is mixed in frame by frame, so the room can answer the volunteer's change the moment it is made.
    const humPeak = scene.boomDb === undefined ? 0 : NOISE_RMS_AT_REFERENCE * gainFor(scene.db) * Math.pow(10, scene.boomDb / 20) * Math.SQRT2;
    const hum = testing.sine({ sampleRate: SAMPLE_RATE, durationSeconds: scene.seconds, frequency: 80, amplitude: 1 });
    if (scene.ringAt !== undefined) {
      const ring = testing.feedbackTone({ sampleRate: SAMPLE_RATE, durationSeconds: 4, frequency: scene.ringHz ?? 2500, growthDbPerSecond: 20, startAmplitude: 0.004, ceilingAmplitude: 0.4 });
      const at = Math.round(scene.ringAt * SAMPLE_RATE);
      for (let i = 0; i < ring.length && at + i < bed.length; i++) bed[at + i] = (bed[at + i] ?? 0) + (ring[i] ?? 0);
    }

    for (let start = 0; start + frameSamples <= bed.length; start += frameSamples) {
      if (script.restartAt !== undefined && !restarted && audioT >= script.restartAt) {
        // The engine dies and comes back: its meters, trackers and advice start from nothing, but the service log carries on.
        restarted = true;
        pipeline = createAnalysisPipeline({ sampleRate: SAMPLE_RATE, ringModel: RING_MODEL });
        builder = createSituationBuilder();
        decider = createDecider();
        // A restart forgets the floor too; it is found again from what the room does next.
        gate = createProgramGate();
        prime();
        decision = decider.state();
        log.restarted();
      }
      audioT += FRAME_SECONDS;
      const block = bed.slice(start, start + frameSamples);
      const sceneT = start / SAMPLE_RATE;
      const swing = fixed && script.swingAfterFix !== undefined ? (script.swingAfterFix ?? 0) : (scene.swingDb ?? 0);
      const moveDb = Math.sin((2 * Math.PI * sceneT) / SWING_PERIOD_SECONDS) * swing + (fixed ? (script.levelAfterFixDb ?? 0) : 0);
      if (moveDb !== 0) {
        const g = Math.pow(10, moveDb / 20);
        for (let i = 0; i < block.length; i++) block[i] = (block[i] ?? 0) * g;
      }
      const inBurst = scene.burst !== undefined && sceneT >= scene.burst.at && sceneT < scene.burst.at + scene.burst.seconds;
      const burstPeak = inBurst ? NOISE_RMS_AT_REFERENCE * gainFor(scene.db) * Math.pow(10, (scene.burst?.boomDb ?? 0) / 20) * Math.SQRT2 : 0;
      if (burstPeak > 0) for (let i = 0; i < block.length; i++) block[i] = (block[i] ?? 0) + burstPeak * (hum[start + i] ?? 0);
      const humNow = fixed && script.boomAfterFix !== undefined ? (script.boomAfterFix === null ? 0 : humPeak * Math.pow(10, script.boomAfterFix / 20)) : humPeak;
      if (humNow > 0) for (let i = 0; i < block.length; i++) block[i] = (block[i] ?? 0) + humNow * (hum[start + i] ?? 0);
      pipeline.push(hearByPhone(phone, block));
      const frame = pipeline.frame();
      const now = frame.timeSeconds;
      const spl = frame.level.aSlowDbfs + offsetDb;
      if (Number.isFinite(spl) && spl > 0) dose += doseFraction(spl, FRAME_SECONDS);

      const instruments = scene.speech ? [{ id: "speech" as const, score: 1, present: true }] : null;
      const gateState = gate.update({ timeSeconds: now, leqFramesDbfs: frame.leqFramesDbfs, excluded: frame.guard.issues.includes("clipping") || frame.guard.issues.includes("handling"), moment: scene.moment, momentConfirmed: true, instruments });

      // One reading a second, as the app takes them.
      if (Math.floor(now) !== Math.floor(now - FRAME_SECONDS)) {
        const situation = builder.update({
          frame,
          moment: scene.moment,
          instruments,
          programPresent: gateState.programPresent,
          speechModulation: null,
          offsetDb,
          doseFraction: dose,
          room: null,
          mixerKind: profile.kind,
          gearGeq: true,
        });
        decision = decider.update({ timeSeconds: now, situation, context: { profile, channels, gear: { geq: true, subAux: true, comp: false }, stageMonitors: 2, moment: scene.moment }, confidence: frame.guard.confidence, momentConfirmed: true });
        const front = decision.cards.find((c) => c.state === "todo");
        if (front && !shownKeys.has(`${front.problemId}|${front.advice.instruction}`)) {
          shownKeys.add(`${front.problemId}|${front.advice.instruction}`);
          advice.push({ t: now, problemId: front.problemId, instruction: front.advice.instruction });
        }
        if (front && firstAdviceAt === null) firstAdviceAt = now;
        if (firstAdviceAt !== null && didItAt === null && front && now >= firstAdviceAt + script.volunteerDelaySeconds) {
          decision = decider.didIt(now);
          didItAt = now;
          fixed = true;
        }
        log.push({
          t: now,
          splA: Number.isFinite(spl) ? spl : null,
          moment: scene.moment,
          ringing: frame.feedback.status === "ringing",
          ringHz: frame.feedback.tones[0]?.frequency ?? null,
          dose,
          activeProblems: decision.cards.filter((c) => c.state === "todo").map((c) => c.problemId),
        });
        log.syncFixes(decision.log);
      }
      t = now;
    }
  }

  const snapshot = log.snapshot();
  return { snapshot, report: buildReport(snapshot), advice, finalDecision: decision, didItAt, audioSeconds: audioT, elapsedSeconds: (performance.now() - started) / 1000 };
}

/** A typical Sunday, shortened: worship with a boomy sub and a loud stretch, speaking with two rings. */
export const SUNDAY: ServiceScript = {
  volunteerDelaySeconds: 5,
  boomAfterFix: -40,
  scenes: [
    { seconds: 180, moment: "worship", db: 84, boomDb: 14 },
    { seconds: 60, moment: "worship", db: 97 },
    { seconds: 60, moment: "worship", db: 84 },
    { seconds: 200, moment: "speaking", db: 76, ringAt: 100, ringHz: 2500 },
    { seconds: 100, moment: "speaking", db: 76, ringAt: 40, ringHz: 2540 },
    { seconds: 60, moment: "speaking", db: 74 },
  ],
};
