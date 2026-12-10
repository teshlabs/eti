import { deconvolveSweep, type ImpulseResponse } from "./deconvolve";
import { reverberationByOctave, reverberationTime, type OctaveDecay } from "./decay";
import { averageResponse, checkRepeatability, thirdOctaveResponse, type Repeatability, type ThirdOctaveResponse } from "./response";
import { createSweep, type Sweep, type SweepSpec } from "./sweep";

/** The sweep every soundcheck plays. Ten seconds matches the approved design and buys about 30 dB of noise rejection. */
export const SOUNDCHECK_SWEEP = { startHz: 40, endHz: 16000, durationSeconds: 10, fadeSeconds: 0.05, amplitude: 0.5 } as const;
export const SOUNDCHECK_PASSES = 3;
export const SOUNDCHECK_GAP_SECONDS = 4;

export function soundcheckSweep(sampleRate: number, overrides: Partial<SweepSpec> = {}): Sweep {
  const endHz = Math.min(SOUNDCHECK_SWEEP.endHz, sampleRate * 0.45);
  return createSweep({ ...SOUNDCHECK_SWEEP, endHz, sampleRate, ...overrides });
}

export interface RoomMeasurement {
  sampleRate: number;
  /** Passes that produced a usable impulse response. */
  passesHeard: number;
  /** Seconds of reverberation, RT60, across the speech range (500 Hz to 2 kHz). Null when the decay could not be measured. */
  rt60Seconds: number | null;
  rt60ByOctave: OctaveDecay[];
  response: ThirdOctaveResponse;
  repeatability: Repeatability | null;
  /** True when at least two passes were heard and they agreed within the tolerance. */
  reliable: boolean;
  /** Lowest peak-to-noise of the passes, dB. */
  worstPeakToNoiseDb: number;
}

export interface MeasureOptions {
  toleranceDb?: number;
}

/**
 * Turn the recorded passes into one room measurement. Each recording holds one whole
 * sweep and its tail. A pass is dropped if its sweep was not heard. The result is called
 * reliable only when at least two passes agree within the tolerance in every band.
 */
export function measureRoom(recordings: Float32Array[], sweep: Sweep, options: MeasureOptions = {}): RoomMeasurement | null {
  const irs: ImpulseResponse[] = [];
  for (const recording of recordings) {
    const ir = deconvolveSweep(recording, sweep);
    if (ir) irs.push(ir);
  }
  if (irs.length === 0) return null;
  const { sampleRate } = sweep.spec;
  const responses = irs.map((ir) => thirdOctaveResponse(ir.samples, sampleRate));
  const repeatability = responses.length >= 2 ? checkRepeatability(responses, options.toleranceDb ?? 1) : null;

  // Reverberation is read from the pass whose response agrees best with the others, or the first.
  const best = repeatability?.oddPassOut == null ? 0 : irs.findIndex((_, i) => i !== repeatability.oddPassOut);
  const chosen = irs[Math.max(0, best)] as ImpulseResponse;
  const byOctave = reverberationByOctave(chosen.samples, sampleRate);
  const speechBands = byOctave.filter((o) => o.centreHz >= 500 && o.centreHz <= 2000 && o.rt60Seconds !== null).map((o) => o.rt60Seconds as number);
  const broadband = reverberationTime(chosen.samples, sampleRate).rt60Seconds;
  const rt60Seconds = speechBands.length > 0 ? speechBands.reduce((a, b) => a + b, 0) / speechBands.length : broadband;

  return {
    sampleRate,
    passesHeard: irs.length,
    rt60Seconds,
    rt60ByOctave: byOctave,
    response: averageResponse(responses),
    repeatability,
    reliable: repeatability !== null && repeatability.ok,
    worstPeakToNoiseDb: Math.min(...irs.map((i) => i.peakToNoiseDb)),
  };
}

/**
 * Where a pass sits in a long recording when the sweep was played by something else
 * (a laptop or a second phone): find the first moment the sound rises well above the
 * background and keep a few seconds before it. The slice is generous because a log
 * sweep is very quiet in its first octave.
 */
export function findFirstPassStart(recording: Float32Array, sampleRate: number): number | null {
  const win = Math.round(0.1 * sampleRate);
  const levels: number[] = [];
  for (let i = 0; i + win <= recording.length; i += win) {
    let sum = 0;
    for (let j = i; j < i + win; j++) sum += (recording[j] as number) ** 2;
    levels.push(10 * Math.log10(sum / win + 1e-20));
  }
  if (levels.length < 20) return null;
  const sorted = [...levels].sort((a, b) => a - b);
  const floor = sorted[Math.floor(sorted.length * 0.2)] as number;
  // 10 dB over the background for half a second running.
  for (let i = 0; i + 5 <= levels.length; i++) {
    let all = true;
    for (let j = 0; j < 5; j++) if ((levels[i + j] as number) < floor + 10) all = false;
    if (all) return i * win;
  }
  return null;
}

/** Cut the three passes out of one recording given where the first sweep began. */
export function slicePasses(recording: Float32Array, sampleRate: number, firstStartSample: number, passes: number, periodSeconds: number, sweepSeconds: number, preSeconds = 3, postSeconds = 3.5): Float32Array[] {
  const out: Float32Array[] = [];
  for (let p = 0; p < passes; p++) {
    const from = Math.max(0, Math.round(firstStartSample + p * periodSeconds * sampleRate - preSeconds * sampleRate));
    const to = Math.min(recording.length, Math.round(firstStartSample + (p * periodSeconds + sweepSeconds + postSeconds) * sampleRate));
    if (to - from > sweepSeconds * sampleRate) out.push(recording.slice(from, to));
  }
  return out;
}
