import { describe, expect, it } from "vitest";
import { testing } from "@eti/dsp";
import { createAnalysisPipeline, type AnalysisPipeline } from "./pipeline";

const SR = 48000;
const { pinkNoise, sine, feedbackTone } = testing;

/** Feed in 128-sample quanta, as the audio thread does. */
function feed(p: AnalysisPipeline, signal: Float32Array, onTick?: (seconds: number) => void): void {
  for (let i = 0; i < signal.length; i += 128) {
    p.push(signal.subarray(i, i + 128));
    onTick?.((i + 128) / SR);
  }
}

describe("analysis pipeline", () => {
  it("reads steady pink noise sensibly on every meter", () => {
    const p = createAnalysisPipeline({ sampleRate: SR });
    feed(p, pinkNoise({ sampleRate: SR, durationSeconds: 8, rms: 0.1 }));
    const f = p.frame();
    expect(f.timeSeconds).toBeCloseTo(8, 6);
    expect(f.guard.issues).toEqual([]);
    expect(f.guard.confidence).toBe(1);
    // The generator's pink spectrum carries on below 20 Hz, where nobody hears it. The meter reads what is left after the
    // 20 Hz high-pass, about a dB under the signal's full-band RMS of -20 dBFS.
    expect(f.level.zSlowDbfs).toBeCloseTo(-21, 0);
    // Pink noise is bass-heavy, so C reads above A.
    expect(f.level.cSlowDbfs).toBeGreaterThan(f.level.aSlowDbfs);
    expect(f.leqA.coveredSeconds).toBeCloseTo(8, 1);
    expect(f.leqA.leq1).toBeCloseTo(f.level.aSlowDbfs, 0);
    expect(f.loudness.momentaryLufs).toBeGreaterThan(-40);
    expect(f.feedback.status).toBe("clear");
    expect(f.bands.centres).toHaveLength(f.bands.levelsDb.length);
    expect(f.bands.levelsDb.every((v) => Number.isFinite(v))).toBe(true);
  });

  it("puts a 1 kHz tone in the 1 kHz band and nowhere in the sub region", () => {
    const p = createAnalysisPipeline({ sampleRate: SR });
    feed(p, sine({ sampleRate: SR, durationSeconds: 6, frequency: 1000, amplitude: 0.5 }));
    const f = p.frame();
    const peak = Math.max(...f.bands.levelsDb);
    expect(f.bands.centres[f.bands.levelsDb.indexOf(peak)]).toBeCloseTo(1000, 6);
    expect(f.level.zSlowDbfs).toBeCloseTo(-9.03, 1);
    expect(f.lowEnd.subDb).toBeLessThan(-70);
  });

  it("catches a ring through the whole chain, and still reports it in a frame read after it has gone", () => {
    const p = createAnalysisPipeline({ sampleRate: SR });
    const signal = pinkNoise({ sampleRate: SR, durationSeconds: 6, rms: 0.05 });
    const ring = feedbackTone({ sampleRate: SR, durationSeconds: 1.2, frequency: 2500, growthDbPerSecond: 40, startAmplitude: 0.02, ceilingAmplitude: 0.4 });
    for (let i = 0; i < ring.length; i++) signal[2 * SR + i] = (signal[2 * SR + i] as number) + (ring[i] as number);
    let caught = -1;
    feed(p, signal.subarray(0, 4 * SR), (t) => {
      if (caught < 0 && p.frame().feedback.status === "ringing") caught = t;
    });
    expect(caught).toBeGreaterThan(2);
    expect(caught).toBeLessThan(3);
  });

  it("does not drop a short ring between two frames", () => {
    const p = createAnalysisPipeline({ sampleRate: SR });
    const signal = pinkNoise({ sampleRate: SR, durationSeconds: 5, rms: 0.05 });
    const ring = feedbackTone({ sampleRate: SR, durationSeconds: 3, frequency: 2500, growthDbPerSecond: 40, startAmplitude: 0.02, ceilingAmplitude: 0.4 });
    for (let i = 0; i < ring.length; i++) signal[SR + i] = (signal[SR + i] as number) + (ring[i] as number);
    // Read a frame only once, long after the ring began: the latched ringing must still be there.
    feed(p, signal.subarray(0, Math.round(2.5 * SR)));
    expect(p.frame().feedback.status).toBe("ringing");
  });

  it("raises the guard on clipped input", () => {
    const p = createAnalysisPipeline({ sampleRate: SR });
    feed(p, sine({ sampleRate: SR, durationSeconds: 1, frequency: 200, amplitude: 3 }).map((v) => Math.max(-1, Math.min(1, v))));
    expect(p.frame().guard.issues).toContain("clipping");
  });

  it("gives the same readings whatever the block size", () => {
    const x = pinkNoise({ sampleRate: SR, durationSeconds: 4, rms: 0.1 });
    const a = createAnalysisPipeline({ sampleRate: SR });
    a.push(x);
    const b = createAnalysisPipeline({ sampleRate: SR });
    feed(b, x);
    const fa = a.frame();
    const fb = b.frame();
    expect(fb.level.aSlowDbfs).toBeCloseTo(fa.level.aSlowDbfs, 6);
    expect(fb.leqA.leq1).toBeCloseTo(fa.leqA.leq1, 6);
    expect(fb.loudness.momentaryLufs).toBeCloseTo(fa.loudness.momentaryLufs, 6);
    expect(fb.bands.levelsDb).toEqual(fa.bands.levelsDb);
  });

  it("works at 44.1 kHz", () => {
    const p = createAnalysisPipeline({ sampleRate: 44100 });
    p.push(sine({ sampleRate: 44100, durationSeconds: 7, frequency: 1000, amplitude: 0.5 }));
    expect(p.frame().level.zSlowDbfs).toBeCloseTo(-9.03, 1);
  });

  it("reset starts again", () => {
    const p = createAnalysisPipeline({ sampleRate: SR });
    feed(p, pinkNoise({ sampleRate: SR, durationSeconds: 3, rms: 0.1 }));
    p.reset();
    expect(p.frame().timeSeconds).toBe(0);
    expect(p.frame().leqA.coveredSeconds).toBe(0);
  });

  it("rejects a sample rate too low for the bands", () => {
    expect(() => createAnalysisPipeline({ sampleRate: 8000 })).toThrow(RangeError);
  });

  it("runs far faster than real time, which is the budget in plan section 11 on a fast machine", () => {
    const x = pinkNoise({ sampleRate: SR, durationSeconds: 20, rms: 0.1 });
    // The best of three passes, timed by this process's own processor time, not the clock. The test files
    // run side by side, so on a shared build machine the clock also counted the other files' work: a single
    // pass read 8.0 to 8.2% on GitHub's runners on 20 Dec 2026, and the best of three by the clock still read
    // 8.1 to 8.3% on 23 Dec with no change to the pipeline, while a slow balance test ran beside it.
    const cpuSeconds = (): number => {
      // Node's own clock of this process; the engine itself never touches Node, so it is declared here only.
      const u = (globalThis as unknown as { process: { cpuUsage(): { user: number; system: number } } }).process.cpuUsage();
      return (u.user + u.system) / 1e6;
    };
    let elapsed = Infinity;
    for (let pass = 0; pass < 3; pass++) {
      const p = createAnalysisPipeline({ sampleRate: SR });
      const start = cpuSeconds();
      feed(p, x);
      elapsed = Math.min(elapsed, cpuSeconds() - start);
    }
    // The budget is 30% of the audio thread on a mid-range phone. A phone core is several
    // times slower than a build machine, so the build machine must stay well under 10% (it measures about 4.5% at the time of writing).
    // The real figure is measured on the phone by the speed test in Developer mode.
    expect(elapsed / 20).toBeLessThan(0.08);
  }, 30_000);
});
