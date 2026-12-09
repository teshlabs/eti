import { fractionalOctaveBands } from "../bands";
import { createFft } from "../fft";
import { nextPowerOfTwo } from "./convolve";
import { decayShape } from "./decay";

export interface ThirdOctaveResponse {
  centres: number[];
  /** Level per band in dB, relative to the average of the 250 Hz to 4 kHz bands. */
  levelsDb: number[];
}

export interface ResponseOptions {
  minHz?: number;
  maxHz?: number;
}

/**
 * How the room and speakers colour the sound, in one-third-octave bands. The impulse
 * response is cut where it sinks into the noise (so noise does not pad the bands) and
 * faded out, then its spectrum is averaged per bin inside each band. Levels are relative
 * to the middle of the spectrum because the playback volume is unknown.
 */
export function thirdOctaveResponse(ir: Float32Array, sampleRate: number, options: ResponseOptions = {}): ThirdOctaveResponse {
  const minHz = options.minHz ?? 63;
  const maxHz = options.maxHz ?? 12500;
  const { peakIndex, endIndex } = decayShape(ir, sampleRate);
  const length = Math.max(64, endIndex - peakIndex);
  const fadeFrom = Math.floor(length * 0.8);
  // Zero padding to at least 2^16 keeps the bins under 1 Hz apart, so the low bands have several bins each.
  const size = nextPowerOfTwo(Math.max(length, 65536));
  const re = new Float64Array(size);
  const im = new Float64Array(size);
  for (let i = 0; i < length && peakIndex + i < ir.length; i++) {
    const fade = i < fadeFrom ? 1 : 0.5 + 0.5 * Math.cos((Math.PI * (i - fadeFrom)) / (length - fadeFrom));
    re[i] = (ir[peakIndex + i] as number) * fade;
  }
  createFft(size).forward(re, im);

  const bands = fractionalOctaveBands(3, minHz, Math.min(maxHz, sampleRate / 2.3));
  const binWidth = sampleRate / size;
  const centres: number[] = [];
  const raw: number[] = [];
  for (const band of bands) {
    const first = Math.max(1, Math.ceil(band.low / binWidth));
    const last = Math.min(size / 2, Math.floor(band.high / binWidth));
    if (last < first) continue;
    let sum = 0;
    for (let k = first; k <= last; k++) sum += (re[k] as number) ** 2 + (im[k] as number) ** 2;
    centres.push(band.centre);
    raw.push(10 * Math.log10(Math.max(sum / (last - first + 1), 1e-30)));
  }
  const mid = raw.filter((_, i) => (centres[i] as number) >= 250 && (centres[i] as number) <= 4000);
  const reference = mid.length > 0 ? mid.reduce((a, b) => a + b, 0) / mid.length : 0;
  return { centres, levelsDb: raw.map((v) => v - reference) };
}

export interface Repeatability {
  /** True when every band agrees across all passes within the tolerance. */
  ok: boolean;
  passes: number;
  /** Highest minus lowest level across the passes, per band. */
  spreadDb: number[];
  worstBandHz: number;
  worstSpreadDb: number;
  /** Passes that stray the most from the others can be dropped; this is the pass to try dropping. */
  oddPassOut: number | null;
}

/**
 * Accept a measurement only when the passes agree: a person walking by, a fan or a
 * speaker that was moved shows up as bands that differ from pass to pass.
 */
export function checkRepeatability(responses: ThirdOctaveResponse[], toleranceDb = 1): Repeatability {
  if (responses.length < 2) throw new RangeError("Need at least two passes to compare");
  const first = responses[0] as ThirdOctaveResponse;
  const spreadDb = first.levelsDb.map((_, band) => {
    const values = responses.map((r) => r.levelsDb[band] as number);
    return Math.max(...values) - Math.min(...values);
  });
  let worst = 0;
  spreadDb.forEach((s, i) => {
    if (s > (spreadDb[worst] as number)) worst = i;
  });
  const worstSpreadDb = spreadDb[worst] ?? 0;
  const ok = spreadDb.every((s) => s <= toleranceDb);

  // The odd pass out is the one furthest from the average of the others, summed over bands.
  let oddPassOut: number | null = null;
  if (!ok && responses.length >= 3) {
    let largest = -1;
    responses.forEach((r, p) => {
      let total = 0;
      r.levelsDb.forEach((v, b) => {
        const others = responses.filter((_, q) => q !== p).map((o) => o.levelsDb[b] as number);
        total += Math.abs(v - others.reduce((a, c) => a + c, 0) / others.length);
      });
      if (total > largest) {
        largest = total;
        oddPassOut = p;
      }
    });
  }
  return { ok, passes: responses.length, spreadDb, worstBandHz: first.centres[worst] ?? 0, worstSpreadDb, oddPassOut };
}

/** The mean of several passes' levels, band by band. */
export function averageResponse(responses: ThirdOctaveResponse[]): ThirdOctaveResponse {
  const first = responses[0];
  if (!first) throw new RangeError("Need at least one response");
  return {
    centres: first.centres,
    levelsDb: first.levelsDb.map((_, b) => responses.reduce((sum, r) => sum + (r.levelsDb[b] as number), 0) / responses.length),
  };
}
