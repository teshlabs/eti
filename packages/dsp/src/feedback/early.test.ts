import { describe, expect, it } from "vitest";
import { createRng } from "../testing";
import { createEarlyWarning } from "./early";

const SR = 48000;
const FFT = 8192;
const DT = 0.02;
const BINS = FFT / 2 + 1;
const BIN_HZ = SR / FFT;

/**
 * Power spectra built directly: a noisy, gently sloping floor, and narrow lines whose height over the floor
 * is given per frame. Each line is two bins wide, as a ring's line is in an 8192-point analysis.
 */
function frames(seconds: number, lines: (t: number) => { hz: number; heightDb: number; steady?: boolean }[], seed = 1): Float64Array[] {
  const rng = createRng(seed);
  const out: Float64Array[] = [];
  for (let i = 0; i < Math.round(seconds / DT); i++) {
    const t = i * DT;
    const p = new Float64Array(BINS);
    for (let k = 0; k < BINS; k++) {
      const floor = Math.pow(10, (-40 - 10 * Math.log10(1 + (k * BIN_HZ) / 500)) / 10);
      // Exponentially distributed bin power, as noise gives.
      p[k] = floor * -Math.log(1 - rng());
    }
    for (const line of lines(t)) {
      const k = Math.round(line.hz / BIN_HZ);
      const floor = Math.pow(10, (-40 - 10 * Math.log10(1 + line.hz / 500)) / 10);
      // A loop's line is filtered noise, so its power flickers from frame to frame; a tone's does not.
      const peak = floor * Math.pow(10, line.heightDb / 10) * (line.steady ? 1 : -Math.log(1 - rng()));
      p[k] = (p[k] as number) + peak;
      p[k + 1] = (p[k + 1] as number) + peak / 4;
    }
    out.push(p);
  }
  return out;
}

function run(spectra: Float64Array[]) {
  const early = createEarlyWarning({ sampleRate: SR, fftSize: FFT, frameIntervalSeconds: DT });
  let first: { t: number; hz: number } | null = null;
  spectra.forEach((s, i) => {
    const w = early.update(s);
    if (w && first === null) first = { t: i * DT, hz: w.frequency };
  });
  return first as { t: number; hz: number } | null;
}

describe("early feedback warning", () => {
  it("warns of a line climbing steadily towards the loop's limit, at its pitch", () => {
    // 6 dB over the floor (6 dB under the limit) climbing to 22 dB over 16 s, as a fader goes up.
    const w = run(frames(20, (t) => [{ hz: 1470, heightDb: Math.min(22, 6 + t) }]));
    expect(w).not.toBeNull();
    expect(Math.abs(w!.hz - 1470)).toBeLessThan(2 * BIN_HZ);
    // It warns while the line is still climbing, before it reaches the top at 16 s.
    expect(w!.t).toBeGreaterThan(8);
    expect(w!.t).toBeLessThan(16);
  });

  it("does not warn of a loop held steady under its limit, however tall its line", () => {
    expect(run(frames(30, () => [{ hz: 2040, heightDb: 18 }]))).toBeNull();
  });

  it("does not warn of a steady test tone", () => {
    expect(run(frames(30, () => [{ hz: 1000, heightDb: 40, steady: true }]))).toBeNull();
  });

  it("does not warn of a pure tone swelling slowly, because a tone does not flicker as a loop does", () => {
    expect(run(frames(20, (t) => [{ hz: 1200, heightDb: Math.min(30, 6 + t), steady: true }]))).toBeNull();
  });

  it("does not warn of a note swelling, because its overtones swell with it", () => {
    const swell = (t: number) => Math.min(30, 6 + 1.5 * t);
    const w = run(frames(20, (t) => [
      { hz: 440, heightDb: swell(t) },
      { hz: 880, heightDb: swell(t) - 3 },
      { hz: 1320, heightDb: swell(t) - 5 },
    ]));
    expect(w).toBeNull();
  });

  it("does not warn of a line that keeps changing pitch, as a melody does", () => {
    const w = run(frames(20, (t) => [{ hz: 600 + 80 * Math.floor(t / 1.5), heightDb: Math.min(25, 8 + t) }]));
    expect(w).toBeNull();
  });
});
