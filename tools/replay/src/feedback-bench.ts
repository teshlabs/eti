import RING_MODEL from "../../../packages/dsp/src/feedback/ring-model.json";
import { createAnalysisPipeline, type AnalysisFrame } from "@eti/engine";
import { createFft, createLineWatcher, createSpectrumAnalyser, testing } from "@eti/dsp";

/**
 * A feedback loop simulated sample by sample, so the detector can be measured against a known truth.
 *
 * A stage microphone hears a source and the PA. The PA plays the microphone back through a channel gain
 * that the volunteer pushes up over time. The speaker reaches the microphone through a room (a direct
 * path and a reverberant tail), so at some pitch the loop gain passes 0 dB and that pitch starts to grow
 * by itself: that moment, and that pitch, are computed exactly from the loop's transfer function, before
 * the run. The phone sits in the congregation and hears the PA through a second room path, with the
 * room's own noise. Etí's analysis pipeline reads the phone's signal exactly as it does in the app.
 *
 * The rooms are statistical (an exponentially decaying random tail, which is how a room sounds above
 * its Schroeder frequency, around 50 to 100 Hz in a church), not measured. The sources are the same
 * synthetic instruments the balance tests use, plus a held sung vowel, a flute-like near-pure tone and
 * a steady test tone, which are the hard cases for any feedback detector.
 */

const SR = 48000;
const BLOCK = 256;
const TAU = 2 * Math.PI;

export type BenchSource = "speech" | "sung vowel" | "organ" | "pad" | "piano" | "flute" | "test tone" | "silence" | "song";

export interface LoopRoom {
  /** Speaker to stage microphone, metres. Sets the loop's delay and how far the direct path dominates. */
  speakerToMicM: number;
  /** Speaker to the phone, metres. */
  speakerToPhoneM: number;
  rt60Seconds: number;
  seed: number;
}

export interface BenchRun {
  room: LoopRoom;
  source: BenchSource;
  /** Seconds of the run. */
  seconds: number;
  /** Loop gain at the worst pitch, dB, at the start and at the end; it moves in a straight line in dB. */
  startMarginDb: number;
  endMarginDb: number;
  /** When the ramp starts, seconds; before it the gain holds at the start. */
  rampStartSeconds: number;
  /** When the ramp ends, seconds; after it the gain holds at the end, as a ring goes on until someone acts. Default: the end of the run. */
  rampEndSeconds?: number;
  /** Room noise at the phone, dB under the program. */
  noiseUnderProgramDb?: number;
  /** Return the phone's signal with the result, for looking into one run. */
  keepPhone?: boolean;
  /** Run the early warning (packages/dsp/src/feedback/early.ts) as well. */
  earlyFeedback?: boolean;
  /** Leave the ring model out, to measure the detector without it. */
  noRingModel?: boolean;
  /** Real recorded music at 48 kHz, mono, heard by the stage mic when the source is "song"; repeated to fill the run. */
  programme?: Float32Array;
  /** Rings found by how they grow (packages/dsp/src/feedback/rise.ts): the app's strict setting when left out, false for the tracker alone, true to keep every tracker ring. */
  riseFeedback?: boolean | "gate";
  /**
   * Describe the lines in the phone's spectrum (packages/dsp/src/feedback/lines.ts) at every look, for
   * training the early warning. The pipeline is not run then, as only the lines are wanted.
   */
  lineFeatures?: boolean;
}

/** One line at one look: when, its pitch, and the numbers that describe it (LINE_FEATURES order). */
export interface BenchLine {
  t: number;
  frequency: number;
  features: number[];
  /**
   * The truth for this line: how much the closed loop boosts its pitch at that moment, dB, the most within
   * one analysis bin of it. 1 / |1 - G| with G the loop's complex gain, so the loop's phase counts as well
   * as its size: 6 dB is a loop 6 dB under the limit at the worst phase, 14 dB about 2 dB under.
   */
  boostDb: number;
}

/** The loop's complex open gain for unit channel gain, on a 0.18 Hz grid: what the closed-loop boost is read from. */
function loopComplex(room: Float64Array): { re: Float64Array; im: Float64Array; binHz: number } {
  const size = 1 << 18;
  const combined = convolve(room, paResponse(4096));
  const fft = createFft(size);
  const re = new Float64Array(size);
  const im = new Float64Array(size);
  re.set(combined.subarray(0, Math.min(combined.length, size)));
  fft.forward(re, im);
  return { re: re.subarray(0, size / 2 + 1), im: im.subarray(0, size / 2 + 1), binHz: SR / size };
}

export interface BenchTruth {
  /** The pitch where the loop gain is highest, Hz. */
  worstHz: number;
  /** Seconds when the loop gain at that pitch reaches 0 dB, or null when it never does. */
  unitySeconds: number | null;
}

export interface BenchResult {
  truth: BenchTruth;
  /** Seconds when the ring stood 10 dB over its own level at unity, in the phone's signal; null when it never did. */
  audibleSeconds: number | null;
  /** The ring's pitch as the phone hears it at that moment, Hz. */
  ringHz: number | null;
  /** First frame Etí reported ringing, its pitch, and the first frame it was watching a tone (any pitch). */
  ringingSeconds: number | null;
  ringingHz: number | null;
  watchingSeconds: number | null;
  /** First frame the pipeline was watching a tone with growth over 1 dB/s, the app's "building" warning. */
  buildingSeconds: number | null;
  /** Frames where Etí said ringing, and the seconds the run lasted. */
  ringingFrames: number;
  frames: number;
  phone?: Float32Array;
  lines?: BenchLine[];
}

/** A room's impulse response: silence for the travel time, the direct sound, then a decaying random tail that grows denser and darker. */
export function roomResponse(distanceM: number, rt60Seconds: number, seed: number, seconds = Math.min(3, 1.2 * rt60Seconds + 0.1)): Float64Array {
  const rng = testing.createRng(seed);
  const n = Math.round(seconds * SR);
  const h = new Float64Array(n);
  const delay = Math.round((distanceM / 343) * SR);
  // The direct path falls as 1/r; the reverberant field is roughly the same everywhere in the room.
  // The critical distance of a church is a few metres, so the tail's level is set against 1/r at 4 m.
  h[delay] = 1 / distanceM;
  const tailLevel = 0.25 / 4;
  const decay = Math.log(1000) / rt60Seconds;
  // Air and seats soak up the top faster than the bottom: a one-pole low-pass whose corner falls with time.
  let lp = 0;
  for (let i = delay + 1; i < n; i++) {
    const t = (i - delay) / SR;
    const corner = 8000 / (1 + t * 2);
    const a = Math.exp((-TAU * corner) / SR);
    lp = (1 - a) * testing.gaussian(rng) + a * lp;
    // The first reflections arrive sparsely; full density after about 80 ms.
    const density = Math.min(1, t / 0.08);
    h[i] = tailLevel * Math.exp(-decay * t) * lp * (0.3 + 0.7 * density) * Math.sqrt(2);
  }
  return h;
}

/** A PA's own shape: a high-pass at 80 Hz and a top that rolls off past 12 kHz, as biquads. */
function paFilter(): (x: number) => number {
  const sections = [biquad("highpass", 80, 0.707), biquad("lowpass", 12000, 0.707), biquad("peak", 2500, 1.2, 3)];
  return (x) => sections.reduce((v, s) => s(v), x);
}

function biquad(kind: "highpass" | "lowpass" | "peak", hz: number, q: number, gainDb = 0): (x: number) => number {
  const w = (TAU * hz) / SR;
  const cos = Math.cos(w);
  const alpha = Math.sin(w) / (2 * q);
  const A = 10 ** (gainDb / 40);
  let b0: number, b1: number, b2: number, a0: number, a1: number, a2: number;
  if (kind === "highpass") [b0, b1, b2, a0, a1, a2] = [(1 + cos) / 2, -(1 + cos), (1 + cos) / 2, 1 + alpha, -2 * cos, 1 - alpha];
  else if (kind === "lowpass") [b0, b1, b2, a0, a1, a2] = [(1 - cos) / 2, 1 - cos, (1 - cos) / 2, 1 + alpha, -2 * cos, 1 - alpha];
  else [b0, b1, b2, a0, a1, a2] = [1 + alpha * A, -2 * cos, 1 - alpha * A, 1 + alpha / A, -2 * cos, 1 - alpha / A];
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  return (x) => {
    const y = (b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0;
    x2 = x1; x1 = x; y2 = y1; y1 = y;
    return y;
  };
}

/** The PA filter's impulse response, so the loop's transfer function includes it exactly. */
function paResponse(n: number): Float64Array {
  const f = paFilter();
  const h = new Float64Array(n);
  for (let i = 0; i < n; i++) h[i] = f(i === 0 ? 1 : 0);
  return h;
}

function nextPow2(n: number): number {
  let p = 1;
  while (p < n) p *= 2;
  return p;
}

/** Magnitude spectrum of a real signal, zero-padded to `size`. */
function magnitude(x: Float64Array, size: number): Float64Array {
  const fft = createFft(size);
  const re = new Float64Array(size);
  const im = new Float64Array(size);
  re.set(x.subarray(0, Math.min(x.length, size)));
  fft.forward(re, im);
  const out = new Float64Array(size / 2 + 1);
  for (let k = 0; k <= size / 2; k++) out[k] = Math.hypot(re[k] as number, im[k] as number);
  return out;
}

/** Linear convolution by FFT. */
function convolve(x: Float64Array, h: Float64Array): Float64Array {
  const size = nextPow2(x.length + h.length);
  const fft = createFft(size);
  const ar = new Float64Array(size), ai = new Float64Array(size), br = new Float64Array(size), bi = new Float64Array(size);
  ar.set(x);
  br.set(h);
  fft.forward(ar, ai);
  fft.forward(br, bi);
  // Inverse through the forward transform: conj(FFT(conj(X))) / N.
  for (let k = 0; k < size; k++) {
    const r = (ar[k] as number) * (br[k] as number) - (ai[k] as number) * (bi[k] as number);
    const i = (ar[k] as number) * (bi[k] as number) + (ai[k] as number) * (br[k] as number);
    ar[k] = r;
    ai[k] = -i;
  }
  fft.forward(ar, ai);
  const out = new Float64Array(x.length + h.length - 1);
  for (let n = 0; n < out.length; n++) out[n] = (ar[n] as number) / size;
  return out;
}

/** The loop's open gain at each pitch, for unit channel gain: PA times the room path, on a fine grid. */
export function loopResponse(room: Float64Array): { hz: Float64Array; gain: Float64Array } {
  const size = 1 << 18;
  const combined = convolve(room, paResponse(4096));
  const mag = magnitude(combined, size);
  const hz = new Float64Array(mag.length);
  for (let k = 0; k < hz.length; k++) hz[k] = (k * SR) / size;
  return { hz, gain: mag };
}

function source(kind: BenchSource, seconds: number, seed: number, programme?: Float32Array): Float32Array {
  const take = { sampleRate: SR, seconds, seed };
  const n = Math.round(seconds * SR);
  if (kind === "song") {
    if (!programme?.length) throw new RangeError("A song run needs its recording");
    // At the level the synthetic sources sit at, so a song drives the loop as hard as they do.
    let power = 0;
    for (const v of programme) power += v * v;
    const gain = 0.1 / Math.max(1e-9, Math.sqrt(power / programme.length));
    const out = new Float32Array(n);
    for (let i = 0; i < n; i++) out[i] = gain * (programme[i % programme.length] as number);
    return out;
  }
  if (kind === "speech") return testing.voice(take);
  if (kind === "organ" || kind === "pad" || kind === "piano") return testing.keys(take, kind);
  if (kind === "silence") return new Float32Array(n);
  const rng = testing.createRng(seed);
  const out = new Float32Array(n);
  if (kind === "test tone") {
    for (let i = 0; i < n; i++) out[i] = 0.3 * Math.sin((TAU * 1000 * i) / SR);
    return out;
  }
  // A held sung vowel (five partials through a formant tilt, 5.5 Hz vibrato) or a flute (a near-pure
  // tone with a weak second partial, breath and a gentle vibrato), each held 3 s per note.
  let phase = 0;
  for (let start = 0; start < n; start += 3 * SR) {
    const f0 = kind === "flute" ? 500 + 700 * rng() : 180 + 220 * rng();
    for (let i = start; i < Math.min(n, start + 3 * SR); i++) {
      const t = (i - start) / SR;
      // Vibrato of about 10 cents for the flute, under the 20 to 35 cents reported for string players
      // (Seashore 1938, Sundberg 1987 and Meyer 1992, as cited in the MMM 2003 vibrato paper mmm-35), so the case stays hard.
      const vib = 1 + (kind === "flute" ? 0.006 : 0.012) * Math.sin(TAU * 5.5 * t);
      phase += (TAU * f0 * vib) / SR;
      const env = Math.min(1, t / 0.15) * Math.min(1, (3 - t) / 0.2);
      const tone = kind === "flute" ? Math.sin(phase) + 0.08 * Math.sin(2 * phase) + 0.02 * testing.gaussian(rng) : [1, 0.7, 0.5, 0.35, 0.25].reduce((s, a, h) => s + a * Math.sin((h + 1) * phase), 0) * 0.5;
      out[i] = 0.3 * env * tone;
    }
  }
  return out;
}

/** Runs one loop and returns what Etí reported against the truth. */
export function runBench(run: BenchRun): BenchResult {
  const n = Math.round(run.seconds * SR);
  const roomToMic = roomResponse(run.room.speakerToMicM, run.room.rt60Seconds, run.room.seed);
  const roomToPhone = roomResponse(run.room.speakerToPhoneM, run.room.rt60Seconds, run.room.seed + 1);
  const { hz, gain } = loopResponse(roomToMic);
  let worst = 0;
  for (let k = 1; k < gain.length; k++) if ((hz[k] as number) > 60 && (hz[k] as number) < 16000 && (gain[k] as number) > (gain[worst] as number)) worst = k;
  // Channel gain that puts the worst pitch at 0 dB; the run's gain is this times the margin.
  const unityGain = 1 / (gain[worst] as number);
  const rampEnd = run.rampEndSeconds ?? run.seconds;
  const marginAt = (t: number): number => {
    if (t <= run.rampStartSeconds) return run.startMarginDb;
    const u = Math.min(1, (t - run.rampStartSeconds) / (rampEnd - run.rampStartSeconds));
    return run.startMarginDb + u * (run.endMarginDb - run.startMarginDb);
  };
  let unitySeconds: number | null = null;
  if (run.endMarginDb >= 0 && run.startMarginDb < 0) {
    unitySeconds = run.rampStartSeconds + ((0 - run.startMarginDb) / (run.endMarginDb - run.startMarginDb)) * (rampEnd - run.rampStartSeconds);
  } else if (run.startMarginDb >= 0) unitySeconds = 0;

  // The loop itself, block by block. The room path's first taps are silent for the travel time, which
  // is longer than a block, so each microphone block needs only speaker blocks already made.
  const src = source(run.source, run.seconds, run.room.seed + 7, run.programme);
  const mic = new Float64Array(n);
  const speaker = new Float64Array(n);
  const pa = paFilter();
  const h = roomToMic;
  const firstTap = h.findIndex((v) => v !== 0);
  if (firstTap < BLOCK) throw new RangeError("The speaker must be far enough from the microphone for the loop to run in blocks");
  // Partitioned convolution: the room response cut into blocks, each block's spectrum kept.
  const size = 2 * BLOCK;
  const fft = createFft(size);
  const parts = Math.ceil(h.length / BLOCK);
  const hRe: Float64Array[] = [], hIm: Float64Array[] = [];
  for (let p = 0; p < parts; p++) {
    const re = new Float64Array(size), im = new Float64Array(size);
    re.set(h.subarray(p * BLOCK, Math.min(h.length, (p + 1) * BLOCK)));
    fft.forward(re, im);
    hRe.push(re);
    hIm.push(im);
  }
  const xRe: Float64Array[] = [], xIm: Float64Array[] = [];
  const accRe = new Float64Array(size), accIm = new Float64Array(size);
  // The PA's own limiter rides the gain down (5 ms attack, half a second release) so a ring stops
  // growing about 20 dB over the program, as it does in a real system, without the distortion a hard
  // clip would add; a clipped ring has overtones, which a real limiter does not give it.
  const limit = 3;
  let envelope = 0;
  const attack = 1 - Math.exp(-1 / (0.005 * SR));
  const release = 1 - Math.exp(-1 / (0.5 * SR));
  // The stage microphone's own hiss, about 70 dB under the source: what a loop with nothing playing rings up from.
  const micNoise = testing.createRng(run.room.seed + 13);
  for (let b = 0; b * BLOCK < n; b++) {
    accRe.fill(0);
    accIm.fill(0);
    for (let p = 1; p <= Math.min(parts - 1, xRe.length); p++) {
      const xr = xRe[xRe.length - p] as Float64Array, xi = xIm[xIm.length - p] as Float64Array, hr = hRe[p] as Float64Array, hi = hIm[p] as Float64Array;
      for (let k = 0; k < size; k++) {
        accRe[k] = (accRe[k] as number) + (xr[k] as number) * (hr[k] as number) - (xi[k] as number) * (hi[k] as number);
        accIm[k] = (accIm[k] as number) + (xr[k] as number) * (hi[k] as number) + (xi[k] as number) * (hr[k] as number);
      }
    }
    // Inverse (conjugate trick), keeping the second half: overlap-save.
    for (let k = 0; k < size; k++) accIm[k] = -(accIm[k] as number);
    fft.forward(accRe, accIm);
    const start = b * BLOCK;
    for (let i = 0; i < BLOCK && start + i < n; i++) {
      const fromRoom = (accRe[BLOCK + i] as number) / size;
      const t = (start + i) / SR;
      mic[start + i] = (src[start + i] as number) + fromRoom + 1e-4 * testing.gaussian(micNoise);
      const g = unityGain * 10 ** (marginAt(t) / 20);
      const y = g * pa(mic[start + i] as number);
      const a = Math.abs(y);
      envelope += (a > envelope ? attack : release) * (a - envelope);
      speaker[start + i] = envelope > limit ? (y * limit) / envelope : y;
    }
    // This block's speaker samples, with the previous block in front, as the next partition's input.
    const re = new Float64Array(size), im = new Float64Array(size);
    re.set(speaker.subarray(Math.max(0, start - BLOCK), start), Math.max(0, BLOCK - start));
    re.set(speaker.subarray(start, Math.min(n, start + BLOCK)), BLOCK);
    fft.forward(re, im);
    xRe.push(re);
    xIm.push(im);
    if (xRe.length > parts) {
      xRe.shift();
      xIm.shift();
    }
  }

  // The phone: the PA through the second room path, the room's own noise, a phone microphone's
  // high-pass, and the converter's ceiling.
  const heard = convolve(speaker, roomToPhone).subarray(0, n);
  const rng = testing.createRng(run.room.seed + 11);
  let progPower = 0;
  const settle = Math.min(n, Math.round(Math.max(1, run.rampStartSeconds) * SR));
  for (let i = 0; i < settle; i++) progPower += (heard[i] as number) ** 2;
  const progRms = Math.sqrt(progPower / settle);
  // A ring at the limiter, as the phone hears it, sits near -9 dBFS: loud, but under the converter's
  // ceiling, as a phone in a church reads a howl. The program falls wherever its own level puts it.
  let tailEnergy = 0;
  for (const v of roomToPhone) tailEnergy += v * v;
  const ceilingRms = (limit / Math.SQRT2) * Math.sqrt(tailEnergy);
  const scale = 10 ** (-9 / 20) / ceilingRms;
  const noiseRms = Math.max(progRms * 10 ** (-(run.noiseUnderProgramDb ?? 30) / 20), ceilingRms * 10 ** (-60 / 20));
  const phone = new Float32Array(n);
  const hp = biquad("highpass", 100, 0.707);
  for (let i = 0; i < n; i++) phone[i] = Math.max(-1, Math.min(1, scale * hp((heard[i] as number) + noiseRms * testing.gaussian(rng))));

  // The lines are read from 32768-point spectra (1.5 Hz bins), a new one every 0.1 s. A loop close to its
  // limit boosts a band only a few Hz wide: at the detector's 8192 points (5.9 Hz bins) the boost is spread
  // over a bin and its leakage and stands only 8 to 15 dB clear of speech, against 10 to 27 dB here.
  let benchLines: BenchLine[] | undefined;
  if (run.lineFeatures) {
    const fftSize = 32768;
    const hop = 4800;
    const analyser = createSpectrumAnalyser(fftSize);
    const watcher = createLineWatcher({ sampleRate: SR, fftSize, frameIntervalSeconds: hop / SR });
    const loop = loopComplex(roomToMic);
    const halfBin = SR / fftSize;
    const boostAt = (t: number, hzAt: number): number => {
      const g = unityGain * 10 ** (marginAt(t) / 20);
      let best = -Infinity;
      for (let k = Math.max(1, Math.floor((hzAt - halfBin) / loop.binHz)); k <= Math.ceil((hzAt + halfBin) / loop.binHz) && k < loop.re.length; k++) {
        const gr = g * (loop.re[k] as number);
        const gi = g * (loop.im[k] as number);
        // Past the limit the loop has no steady boost: it grows. That counts as the most there is.
        if (gr * gr + gi * gi >= 1) return 40;
        best = Math.max(best, -10 * Math.log10((1 - gr) * (1 - gr) + gi * gi));
      }
      return Math.round(best * 100) / 100;
    };
    benchLines = [];
    for (let end = fftSize; end <= n; end += hop) {
      const found = watcher.update(analyser.analyse(phone.subarray(end - fftSize, end)));
      if (found) {
        for (const l of found) {
          benchLines.push({ t: end / SR, frequency: l.frequency, features: Array.from(l.features, (v) => Math.round(v * 1000) / 1000), boostDb: boostAt(end / SR, l.frequency) });
        }
      }
    }
  }

  // Etí's pipeline reads the phone ten frames a second, exactly as the app does.
  const pipeline = createAnalysisPipeline({ sampleRate: SR, ...(run.noRingModel ? {} : { ringModel: RING_MODEL }), ...(run.earlyFeedback ? { earlyFeedback: true } : {}), ...(run.riseFeedback !== undefined ? { riseFeedback: run.riseFeedback } : {}) });
  const frameEvery = SR / 10;
  let ringingSeconds: number | null = null, ringingHz: number | null = null, watchingSeconds: number | null = null, buildingSeconds: number | null = null;
  let ringingFrames = 0, frames = 0;
  for (let at = 0; at < (run.lineFeatures ? 0 : n); at += frameEvery) {
    pipeline.push(phone.subarray(at, Math.min(n, at + frameEvery)));
    const f: AnalysisFrame = pipeline.frame();
    frames++;
    const t = (at + frameEvery) / SR;
    const top = f.feedback.tones[0];
    if (f.feedback.status === "ringing") {
      ringingFrames++;
      if (ringingSeconds === null) {
        ringingSeconds = t;
        ringingHz = f.feedback.tones.find((x) => x.state === "ringing")?.frequency ?? top?.frequency ?? null;
      }
    }
    if (f.feedback.status !== "clear" && watchingSeconds === null) watchingSeconds = t;
    if (f.feedback.status === "watching" && f.feedback.tones.some((x) => x.building) && buildingSeconds === null) buildingSeconds = t;
  }

  // The pitch that actually rang is where the loop's gain and phase both allow it, which the largest gain
  // alone does not pin down: it is read from the speaker at the end, where the ring has taken over.
  // It became plain to hear when its narrow band in the phone's signal stood 10 dB over where it was at
  // the moment the loop first could ring.
  let audibleSeconds: number | null = null;
  let ringHz: number | null = null;
  const worstHz = hz[worst] as number;
  if (unitySeconds !== null) {
    const endSpectrum = spectrumAt(Float32Array.from(speaker), run.seconds);
    const lowest = Math.ceil((60 * WIN) / SR);
    let best = lowest;
    for (let k = lowest + 1; k < endSpectrum.length - 1; k++) if ((endSpectrum[k] as number) > (endSpectrum[best] as number)) best = k;
    const candidate = peakNear(Float32Array.from(speaker), run.seconds, (best * SR) / WIN);
    const level = (t: number): number => narrowLevel(phone, t, candidate);
    const base = level(Math.max(0.5, unitySeconds));
    for (let t = Math.max(0.5, unitySeconds); t <= run.seconds; t += 0.05) {
      if (level(t) >= base + 10) {
        audibleSeconds = t;
        ringHz = candidate;
        break;
      }
    }
  }
  return { truth: { worstHz, unitySeconds }, audibleSeconds, ringHz, ringingSeconds, ringingHz, watchingSeconds, buildingSeconds, ringingFrames, frames, ...(run.keepPhone ? { phone } : {}), ...(benchLines ? { lines: benchLines } : {}) };
}

const WIN = 8192;
const hann = Float64Array.from({ length: WIN }, (_, i) => 0.5 - 0.5 * Math.cos((TAU * i) / (WIN - 1)));

function spectrumAt(x: Float32Array, t: number): Float64Array {
  const end = Math.min(x.length, Math.round(t * SR));
  const re = new Float64Array(WIN);
  const start = end - WIN;
  for (let i = 0; i < WIN; i++) re[i] = start + i >= 0 ? (x[start + i] as number) * (hann[i] as number) : 0;
  const out = magnitude(re, WIN);
  for (let k = 0; k < out.length; k++) out[k] = (out[k] as number) ** 2;
  return out;
}

/** Power within half a GEQ band (1/6 octave) of a pitch, dB, over the last 8192 samples before t. */
function narrowLevel(x: Float32Array, t: number, hz: number): number {
  const s = spectrumAt(x, t);
  const lo = Math.floor((hz * 2 ** (-1 / 12) * WIN) / SR), hi = Math.ceil((hz * 2 ** (1 / 12) * WIN) / SR);
  let p = 0;
  for (let k = lo; k <= hi; k++) p += s[k] as number;
  return 10 * Math.log10(p + 1e-30);
}

/** The loudest bin within a sixth of an octave of a pitch, Hz. */
function peakNear(x: Float32Array, t: number, hz: number): number {
  const s = spectrumAt(x, t);
  const lo = Math.floor((hz * 2 ** (-1 / 6) * WIN) / SR), hi = Math.ceil((hz * 2 ** (1 / 6) * WIN) / SR);
  let best = lo;
  for (let k = lo; k <= hi; k++) if ((s[k] as number) > (s[best] as number)) best = k;
  return (best * SR) / WIN;
}
