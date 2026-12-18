import { createFft } from "@eti/dsp";

/**
 * Lines up a phone recording of a service with the desk's own multitrack of the same service (the
 * XR18 records every input over USB), then says which desk channels were playing in each stretch
 * of the phone recording. That turns a Sunday into bench material: the phone hears the room, and
 * the desk says what was really playing, channel by channel, without anyone labelling by ear.
 *
 * How it lines them up: both recordings are cut into 10 ms hops, and each hop's level rise (how much
 * louder it got than the hop before, in dB, ignoring falls) is the "onset" signal. Onsets survive
 * the room, the phone's microphone and the desk's gain, where raw waveforms and levels do not. The
 * two onset signals are cross-correlated by FFT; the peak is the offset. Doing that again on a
 * window at the start and at the end gives the clock drift between phone and desk.
 */

/** Hop length for the onset signals: 10 ms, so the offset is found to within a few ms after refinement. */
export const HOP_SECONDS = 0.01;

/** Mean square of each hop: everything later steps need, so a long multitrack never has to sit in memory. */
export function hopEnergies(samples: Float32Array, sampleRate: number, hopSeconds = HOP_SECONDS): Float64Array {
  const hop = Math.max(1, Math.round(sampleRate * hopSeconds));
  const out = new Float64Array(Math.floor(samples.length / hop));
  for (let h = 0; h < out.length; h++) {
    let sum = 0;
    for (let i = h * hop; i < (h + 1) * hop; i++) sum += (samples[i] as number) ** 2;
    out[h] = sum / hop;
  }
  return out;
}

/** Onset strength per hop: positive rises of the hop level, in dB. */
export function onsetsFromEnergy(energy: Float64Array): Float64Array {
  const out = new Float64Array(energy.length);
  let previous = 0;
  for (let h = 0; h < energy.length; h++) {
    // The floor keeps digital silence from making huge rises out of nothing.
    const db = 10 * Math.log10((energy[h] as number) + 1e-9);
    out[h] = h === 0 ? 0 : Math.max(0, db - previous);
    previous = db;
  }
  return out;
}

export function onsets(samples: Float32Array, sampleRate: number, hopSeconds = HOP_SECONDS): Float64Array {
  return onsetsFromEnergy(hopEnergies(samples, sampleRate, hopSeconds));
}

/** Hop energies of several channels added together: the desk's stand-in for what the room heard. */
export function sumEnergies(channels: readonly Float64Array[]): Float64Array {
  const out = new Float64Array(Math.max(0, ...channels.map((c) => c.length)));
  for (const c of channels) for (let i = 0; i < c.length; i++) out[i] = (out[i] as number) + (c[i] as number);
  return out;
}

export interface Lag {
  /** Hops by which `phone` is later than `desk`: phone hop i + lag matches desk hop i. Fractional after refinement. */
  lag: number;
  /** Peak over the next best peak at least half a second away. Above about 1.5 the match is clear. */
  clarity: number;
}

const nextPow2 = (n: number): number => 2 ** Math.ceil(Math.log2(Math.max(2, n)));

/**
 * The lag, within [minLag, maxLag] hops, at which `phone` best matches `desk`. Both signals have
 * their mean removed first, so a busy stretch is not favoured just for being busy.
 */
export function bestLag(phone: Float64Array, desk: Float64Array, minLag: number, maxLag: number): Lag {
  const size = nextPow2(phone.length + desk.length);
  const fft = createFft(size);
  const centre = (x: Float64Array): Float64Array => {
    let mean = 0;
    for (const v of x) mean += v;
    mean /= x.length || 1;
    const re = new Float64Array(size);
    for (let i = 0; i < x.length; i++) re[i] = (x[i] as number) - mean;
    return re;
  };
  const aRe = centre(phone);
  const aIm = new Float64Array(size);
  const bRe = centre(desk);
  const bIm = new Float64Array(size);
  fft.forward(aRe, aIm);
  fft.forward(bRe, bIm);
  // A times the conjugate of B, conjugated again so a forward FFT does the inverse.
  for (let i = 0; i < size; i++) {
    const re = (aRe[i] as number) * (bRe[i] as number) + (aIm[i] as number) * (bIm[i] as number);
    const im = (aIm[i] as number) * (bRe[i] as number) - (aRe[i] as number) * (bIm[i] as number);
    aRe[i] = re;
    aIm[i] = -im;
  }
  fft.forward(aRe, aIm);
  // Negative lags wrap to the end of the buffer.
  const at = (lag: number): number => (aRe[((lag % size) + size) % size] as number) / size;

  let best = minLag;
  for (let lag = minLag; lag <= maxLag; lag++) if (at(lag) > at(best)) best = lag;
  const apart = Math.round(0.5 / HOP_SECONDS);
  let second = -Infinity;
  for (let lag = minLag; lag <= maxLag; lag++) if (Math.abs(lag - best) >= apart) second = Math.max(second, at(lag));
  const peak = at(best);
  const clarity = second > 0 ? peak / second : peak > 0 ? Infinity : 0;

  // A parabola through the peak and its neighbours places it between hops.
  const left = at(best - 1);
  const right = at(best + 1);
  const bend = left - 2 * peak + right;
  const shift = bend < 0 ? Math.max(-0.5, Math.min(0.5, (0.5 * (left - right)) / bend)) : 0;
  return { lag: best + shift, clarity };
}

export interface Alignment {
  /** Phone time = desk time x (1 + drift) + offset, in seconds. */
  offsetSeconds: number;
  /** Clock difference between the phone and the desk, in parts per million. Zero when too short to tell. */
  driftPpm: number;
  /** How clear the whole-recording match was (see Lag.clarity). */
  clarity: number;
}

export interface AlignOptions {
  /** Largest offset searched, either way, in seconds. A phone started up to ten minutes apart is found. */
  maxOffsetSeconds?: number;
  /** Length of the start and end windows used for drift, in seconds. */
  windowSeconds?: number;
}

/** Lines up the phone's onsets with the desk's (both from `onsets`). */
export function align(phone: Float64Array, desk: Float64Array, options: AlignOptions = {}): Alignment {
  const maxLag = Math.round((options.maxOffsetSeconds ?? 600) / HOP_SECONDS);
  const coarse = bestLag(phone, desk, -maxLag, maxLag);
  const window = Math.round((options.windowSeconds ?? 300) / HOP_SECONDS);
  // Drift is only measurable when the two windows are well apart.
  if (desk.length < window * 3) return { offsetSeconds: coarse.lag * HOP_SECONDS, driftPpm: 0, clarity: coarse.clarity };

  // Search each window only near the coarse answer: two seconds either way covers 1000 ppm over half an hour.
  const near = Math.round(2 / HOP_SECONDS);
  const at = (start: number): number => {
    const piece = desk.subarray(start, start + window);
    const base = Math.round(coarse.lag) + start;
    return bestLag(phone, piece, base - near, base + near).lag - start;
  };
  const first = at(0);
  const lastStart = desk.length - window;
  const last = at(lastStart);
  const drift = (last - first) / lastStart;
  return {
    // The start window's centre is at window / 2; bring its lag back to desk time zero.
    offsetSeconds: (first - (drift * window) / 2) * HOP_SECONDS,
    driftPpm: drift * 1e6,
    clarity: coarse.clarity,
  };
}

/** Desk time, in seconds, of a moment in the phone recording. */
export function deskTime(phoneSeconds: number, alignment: Alignment): number {
  return (phoneSeconds - alignment.offsetSeconds) / (1 + alignment.driftPpm / 1e6);
}

export interface DeskChannel {
  /** What the channel carries, as the bench's instrument names ("singing", "kit"), or null to leave it out. */
  instrument: string | null;
  /** Hop energies of the channel (see hopEnergies), 10 ms each. */
  energy: Float64Array;
}

export interface Stretch {
  /** Start and end in the phone recording, seconds. */
  start: number;
  end: number;
  /** Instruments whose desk channel was playing, sorted. Empty when the desk was quiet. */
  instruments: string[];
  /** False when this stretch of the phone recording falls outside the desk recording. */
  covered: boolean;
}

/** A channel counts as playing when it is this far above its own quiet level... */
const ABOVE_FLOOR_DB = 12;
/** ...and at least this loud, so a noisy open channel is not taken for an instrument. */
const PLAYING_DBFS = -55;

function levelDb(energy: Float64Array, from: number, to: number): number {
  let sum = 0;
  const a = Math.max(0, from);
  const b = Math.min(energy.length, to);
  for (let i = a; i < b; i++) sum += energy[i] as number;
  return b > a ? 10 * Math.log10(sum / (b - a) + 1e-12) : -120;
}

/**
 * For each stretch of the phone recording, which desk channels were playing. Each channel is
 * judged against its own quiet level (the tenth percentile of its one-second levels), so a hot
 * gain on one channel does not make it look busier than the rest.
 */
export function deskActivity(channels: readonly DeskChannel[], phoneSeconds: number, alignment: Alignment, stretchSeconds = 30): Stretch[] {
  const hopsPerSecond = Math.round(1 / HOP_SECONDS);
  const count = Math.ceil(phoneSeconds / stretchSeconds);
  const deskSeconds = Math.max(0, ...channels.map((c) => c.energy.length)) * HOP_SECONDS;
  const spans = Array.from({ length: count }, (_, j) => {
    const start = j * stretchSeconds;
    const end = Math.min(phoneSeconds, start + stretchSeconds);
    return { start, end, from: deskTime(start, alignment), to: deskTime(end, alignment) };
  });
  const playing = channels.map((channel) => {
    if (!channel.instrument) return spans.map(() => false);
    const levels = spans.map((s) => levelDb(channel.energy, Math.round(s.from * hopsPerSecond), Math.round(s.to * hopsPerSecond)));
    // The quiet level comes from one-second blocks over the whole recording: even a channel that plays
    // in every stretch has gaps between songs, which a stretch-sized average would hide.
    const blocks: number[] = [];
    for (let i = 0; i + hopsPerSecond <= channel.energy.length; i += hopsPerSecond) blocks.push(levelDb(channel.energy, i, i + hopsPerSecond));
    blocks.sort((x, y) => x - y);
    const floor = blocks[Math.floor(blocks.length * 0.1)] ?? -120;
    return levels.map((db) => db >= PLAYING_DBFS && db >= floor + ABOVE_FLOOR_DB);
  });
  return spans.map((s, j) => ({
    start: s.start,
    end: s.end,
    covered: s.from >= 0 && s.to <= deskSeconds + 1e-9,
    instruments: [...new Set(channels.flatMap((c, k) => (playing[k]?.[j] && c.instrument ? [c.instrument] : [])))].sort(),
  }));
}
