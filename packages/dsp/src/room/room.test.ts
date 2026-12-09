import { describe, expect, it } from "vitest";
import { createLowpassForTest } from "./test-helpers";
import { convolveReal } from "./convolve";
import { createSweep, sweepTrain } from "./sweep";
import { deconvolveSweep } from "./deconvolve";
import { reverberationByOctave, reverberationTime } from "./decay";
import { checkRepeatability, thirdOctaveResponse } from "./response";
import { findFirstPassStart, measureRoom, slicePasses } from "./measure";
import { createRng, decayingImpulse, gaussian } from "../testing";

const FS = 16000;
// A short sweep keeps the tests quick; the maths is the same as the ten-second one the app plays.
const sweep = createSweep({ sampleRate: FS, startHz: 40, endHz: 6000, durationSeconds: 3, fadeSeconds: 0.05, amplitude: 0.5 });

function room(rt60: number, seconds = 2, seed = 1): Float32Array {
  return decayingImpulse({ sampleRate: FS, durationSeconds: seconds, rt60Seconds: rt60, seed });
}

/** What a phone would record: the sweep through the room, after some delay, plus noise. */
function record(ir: Float32Array, options: { delaySeconds?: number; noiseRms?: number; seed?: number; tailSeconds?: number } = {}): Float32Array {
  const delay = Math.round((options.delaySeconds ?? 0.37) * FS);
  const tail = Math.round((options.tailSeconds ?? 3.5) * FS);
  const wet = convolveReal(sweep.signal, ir);
  const out = new Float32Array(delay + sweep.signal.length + tail);
  const rng = createRng(options.seed ?? 5);
  const noise = options.noiseRms ?? 0;
  for (let i = 0; i < out.length; i++) {
    const j = i - delay;
    out[i] = (j >= 0 && j < wet.length ? (wet[j] as number) : 0) + noise * gaussian(rng);
  }
  return out;
}

describe("convolveReal", () => {
  it("matches direct convolution", () => {
    const rng = createRng(3);
    const a = Float32Array.from({ length: 37 }, () => rng() - 0.5);
    const b = Float32Array.from({ length: 21 }, () => rng() - 0.5);
    const fast = convolveReal(a, b);
    for (let n = 0; n < a.length + b.length - 1; n++) {
      let sum = 0;
      for (let k = 0; k < a.length; k++) if (n - k >= 0 && n - k < b.length) sum += (a[k] as number) * (b[n - k] as number);
      expect(fast[n]).toBeCloseTo(sum, 9);
    }
  });

  it("returns nothing for an empty input", () => {
    expect(convolveReal([], [1, 2]).length).toBe(0);
  });
});

describe("sweep", () => {
  it("stays inside the amplitude asked for and starts and ends quietly", () => {
    expect(Math.max(...sweep.signal.map(Math.abs))).toBeLessThanOrEqual(0.5 + 1e-6);
    expect(Math.abs(sweep.signal[0] as number)).toBeLessThan(1e-3);
    expect(Math.abs(sweep.signal[sweep.signal.length - 1] as number)).toBeLessThan(1e-2);
  });

  it("rises in pitch from the start frequency to the end frequency", () => {
    const zeroCrossings = (from: number, to: number): number => {
      let c = 0;
      for (let i = from + 1; i < to; i++) if ((sweep.signal[i - 1] as number) < 0 && (sweep.signal[i] as number) >= 0) c++;
      return c;
    };
    // About 0.2 s at each end: cycles counted over the window give the pitch there.
    const w = Math.round(0.2 * FS);
    const low = zeroCrossings(Math.round(0.1 * FS), Math.round(0.1 * FS) + w) / 0.2;
    const n = sweep.signal.length;
    const high = zeroCrossings(n - w - Math.round(0.1 * FS), n - Math.round(0.1 * FS)) / 0.2;
    expect(low).toBeLessThan(120);
    expect(high).toBeGreaterThan(3000);
  });

  it("builds a train of passes with the lead and gap asked for", () => {
    const train = sweepTrain(sweep, 3, 2, 0.5);
    expect(train.startSeconds).toEqual([0.5, 5.5, 10.5]);
    expect(train.signal.length).toBe(Math.round((0.5 + 3 * 5) * FS));
    expect(train.periodSeconds).toBe(5);
  });

  it("rejects a sweep above the Nyquist frequency", () => {
    expect(() => createSweep({ sampleRate: FS, startHz: 40, endHz: 9000, durationSeconds: 2 })).toThrow(RangeError);
  });
});

describe("deconvolution", () => {
  it("turns the sweep itself into a spike at the delay, whatever the delay is", () => {
    const delta = new Float32Array(200);
    delta[0] = 1;
    const ir = deconvolveSweep(record(delta, { delaySeconds: 0.81 }), sweep);
    expect(ir).not.toBeNull();
    expect(ir!.arrivalSample).toBeGreaterThan(Math.round(0.81 * FS) - 3);
    expect(ir!.arrivalSample).toBeLessThan(Math.round(0.81 * FS) + 3);
    expect(Math.abs(ir!.samples[Math.round(0.003 * FS)] as number)).toBeCloseTo(1, 2);
  });

  it("gives a flat response for a perfect room across the sweep's range", () => {
    const delta = new Float32Array(200);
    delta[0] = 1;
    const ir = deconvolveSweep(record(delta), sweep, { lengthSeconds: 1 })!;
    const response = thirdOctaveResponse(ir.samples, FS, { minHz: 100, maxHz: 5000 });
    for (const level of response.levelsDb) expect(Math.abs(level)).toBeLessThan(1.5);
  });

  it("finds nothing when the sweep was never played", () => {
    const rng = createRng(2);
    const quiet = Float32Array.from({ length: 12 * FS }, () => 0.01 * gaussian(rng));
    expect(deconvolveSweep(quiet, sweep)).toBeNull();
  });

  it("finds nothing in a recording shorter than the sweep", () => {
    expect(deconvolveSweep(new Float32Array(FS), sweep)).toBeNull();
  });
});

describe("RT60 by backward integration", () => {
  it.each([0.3, 0.6, 1.0, 1.8])("reads %s s from an impulse response with that decay, within 10%", (rt60) => {
    const ir = room(rt60, Math.max(2, rt60 * 2));
    const result = reverberationTime(ir, FS);
    expect(result.rt60Seconds).not.toBeNull();
    expect(Math.abs((result.rt60Seconds as number) - rt60) / rt60).toBeLessThan(0.1);
    expect(result.method).toBe("T20");
  });

  it("reads each octave band of a room whose decay is the same everywhere", () => {
    const ir = room(1.0, 3);
    const bands = reverberationByOctave(ir, FS);
    for (const band of bands) {
      if (band.centreHz > 3000) continue; // near the 16 kHz sample rate's top band the filter skirts misbehave
      expect(band.rt60Seconds).not.toBeNull();
      expect(Math.abs((band.rt60Seconds as number) - 1.0) / 1.0).toBeLessThan(0.15);
    }
  });

  it("reports nothing for a response too short to hold a decay", () => {
    expect(reverberationTime(new Float32Array(100), FS).rt60Seconds).toBeNull();
  });

  it("is not fooled by a noise floor: noise taken out, the same decay comes back", () => {
    const rng = createRng(11);
    const ir = room(0.8, 3);
    const noisy = Float32Array.from(ir, (v) => v + 0.003 * gaussian(rng));
    const result = reverberationTime(noisy, FS);
    expect(Math.abs((result.rt60Seconds as number) - 0.8) / 0.8).toBeLessThan(0.1);
  });
});

describe("a whole soundcheck on a synthetic room", () => {
  it.each([0.5, 1.2])("measures a room of %s s within 10% from three noisy recordings", (rt60) => {
    const ir = room(rt60, 3);
    const recordings = [1, 2, 3].map((seed) => record(ir, { noiseRms: 0.002, seed, delaySeconds: 0.2 + 0.1 * seed }));
    const result = measureRoom(recordings, sweep)!;
    expect(result.passesHeard).toBe(3);
    expect(Math.abs((result.rt60Seconds as number) - rt60) / rt60).toBeLessThan(0.1);
  });

  it("accepts three passes that agree within 1 dB per band", () => {
    const ir = room(0.8, 3);
    const recordings = [1, 2, 3].map((seed) => record(ir, { noiseRms: 0.002, seed }));
    const result = measureRoom(recordings, sweep)!;
    expect(result.repeatability!.worstSpreadDb).toBeLessThan(1);
    expect(result.reliable).toBe(true);
  });

  it("does not accept passes when the room changed between them", () => {
    const ir = room(0.8, 3);
    // Someone steps in front of the phone: a strong reflection arrives 1.5 ms after the direct sound in the middle pass.
    const changed = Float32Array.from(ir, (v, i) => v + 0.9 * (ir[i - Math.round(0.0015 * FS)] ?? 0));
    const recordings = [record(ir, { noiseRms: 0.002, seed: 1 }), record(changed, { noiseRms: 0.002, seed: 2 }), record(ir, { noiseRms: 0.002, seed: 3 })];
    const result = measureRoom(recordings, sweep)!;
    expect(result.reliable).toBe(false);
    expect(result.repeatability!.oddPassOut).toBe(1);
  });

  it("keeps working in loud background noise because the sweep stands well above it", () => {
    const ir = room(0.8, 3);
    const recordings = [1, 2, 3].map((seed) => record(ir, { noiseRms: 0.1, seed }));
    const result = measureRoom(recordings, sweep)!;
    expect(result.reliable).toBe(true);
    expect(Math.abs((result.rt60Seconds as number) - 0.8) / 0.8).toBeLessThan(0.1);
  });

  it("is not reliable with only one heard pass", () => {
    const ir = room(0.8, 3);
    const rng = createRng(4);
    const silent = Float32Array.from({ length: record(ir).length }, () => 0.001 * gaussian(rng));
    const result = measureRoom([record(ir), silent, silent], sweep)!;
    expect(result.passesHeard).toBe(1);
    expect(result.reliable).toBe(false);
  });

  it("returns null when no pass was heard", () => {
    expect(measureRoom([new Float32Array(5 * FS)], sweep)).toBeNull();
  });

  it("sees a speaker that cannot reproduce high pitches as a drop in the top bands", () => {
    const ir = room(0.5, 2);
    const dull = createLowpassForTest(ir, 1500, FS);
    const result = measureRoom([record(dull, { noiseRms: 0.0005 })], sweep)!;
    const at = (hz: number): number => result.response.levelsDb[result.response.centres.findIndex((c) => c >= hz)] as number;
    expect(at(4000)).toBeLessThan(at(500) - 15);
  });
});

describe("repeatability", () => {
  const flat = { centres: [100, 200, 400], levelsDb: [0, 0, 0] };
  it("passes passes that are within the tolerance", () => {
    const result = checkRepeatability([flat, { ...flat, levelsDb: [0.4, -0.3, 0.2] }, { ...flat, levelsDb: [-0.3, 0.2, 0.1] }]);
    expect(result.ok).toBe(true);
  });

  it("names the worst band when a pass strays", () => {
    const result = checkRepeatability([flat, flat, { ...flat, levelsDb: [0, 2.5, 0] }]);
    expect(result.ok).toBe(false);
    expect(result.worstBandHz).toBe(200);
    expect(result.worstSpreadDb).toBeCloseTo(2.5, 6);
    expect(result.oddPassOut).toBe(2);
  });

  it("needs two passes", () => {
    expect(() => checkRepeatability([flat])).toThrow(RangeError);
  });
});

describe("passes played by another device", () => {
  it("finds the start of the first sweep and cuts the passes out of one long recording", () => {
    const ir = room(0.6, 2);
    const one = record(ir, { delaySeconds: 0, tailSeconds: 0 });
    const gap = Math.round(3 * FS);
    const lead = Math.round(7.3 * FS);
    const long = new Float32Array(lead + 3 * (one.length + gap) + Math.round(4 * FS));
    const rng = createRng(9);
    for (let i = 0; i < long.length; i++) long[i] = 0.0005 * gaussian(rng);
    for (let p = 0; p < 3; p++) for (let i = 0; i < one.length; i++) long[lead + p * (one.length + gap) + i] = (long[lead + p * (one.length + gap) + i] as number) + (one[i] as number);

    const start = findFirstPassStart(long, FS);
    expect(start).not.toBeNull();
    expect(Math.abs((start as number) - lead)).toBeLessThan(Math.round(1.5 * FS));

    const period = (one.length + gap) / FS;
    const slices = slicePasses(long, FS, start as number, 3, period, sweep.spec.durationSeconds);
    expect(slices).toHaveLength(3);
    const result = measureRoom(slices, sweep)!;
    expect(result.passesHeard).toBe(3);
    expect(Math.abs((result.rt60Seconds as number) - 0.6) / 0.6).toBeLessThan(0.12);
  });

  it("finds no start in silence", () => {
    expect(findFirstPassStart(new Float32Array(10 * FS), FS)).toBeNull();
  });
});
