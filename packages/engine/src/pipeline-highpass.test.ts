import { testing } from "@eti/dsp";
import { describe, expect, it } from "vitest";
import { createAnalysisPipeline } from "./pipeline";
import { toneView } from "./tone";

const SR = 24000;

/** A silent room as a phone hears it at 5 am: a DC offset, 1/f noise and a few knocks of the hand, all under 20 Hz. */
function silentRoomWithJunk(seconds: number, withJunk: boolean): Float32Array {
  const noise = testing.pinkNoise({ sampleRate: SR, durationSeconds: seconds, rms: Math.pow(10, -75 / 20), seed: 4 });
  if (!withJunk) return noise;
  const out = Float32Array.from(noise);
  for (let i = 0; i < out.length; i++) out[i] = (out[i] ?? 0) + 0.02;
  // Three handling bumps: a 10 Hz swing that dies away over about a third of a second.
  for (const at of [3, 5, 7]) {
    for (let i = 0; i < SR * 0.5; i++) {
      const k = Math.round(at * SR) + i;
      out[k] = (out[k] ?? 0) + 0.06 * Math.exp(-i / (SR * 0.15)) * Math.sin((2 * Math.PI * 10 * i) / SR);
    }
  }
  return out;
}

function run(signal: Float32Array) {
  const p = createAnalysisPipeline({ sampleRate: SR });
  const block = SR / 100;
  for (let at = 0; at + block <= signal.length; at += block) p.push(signal.subarray(at, at + block));
  return p.frame();
}

describe("the audio path removes DC and sub-20 Hz content before every meter", () => {
  const clean = run(silentRoomWithJunk(18, false));
  const junk = run(silentRoomWithJunk(18, true));

  it("reads the same level with or without a DC offset and handling bumps", () => {
    // Without the high-pass the 0.02 offset alone reads as about -34 dBFS, 40 dB over the noise.
    expect(Math.abs(junk.level.zSlowDbfs - clean.level.zSlowDbfs)).toBeLessThan(1);
    expect(Math.abs(junk.loudness.shortTermLufs - clean.loudness.shortTermLufs)).toBeLessThan(1);
  });

  it("does not read as bass-heavy", () => {
    const tone = toneView(junk.bands.centres, junk.bands.levelsDb);
    const cleanTone = toneView(clean.bands.centres, clean.bands.levelsDb);
    expect(tone?.zones[0]?.status).not.toBe("high");
    expect(Math.abs((tone?.zones[0]?.deviationDb ?? 0) - (cleanTone?.zones[0]?.deviationDb ?? 0))).toBeLessThan(1);
  });

  it("leaves the listen guard on the raw signal, so a thump is still seen as handling", () => {
    const p = createAnalysisPipeline({ sampleRate: SR });
    const signal = silentRoomWithJunk(6, true);
    const block = SR / 100;
    let handled = false;
    for (let at = 0; at + block <= signal.length; at += block) {
      p.push(signal.subarray(at, at + block));
      if (p.frame().guard.issues.includes("handling")) handled = true;
    }
    expect(handled).toBe(true);
  });

  it("passes the first octave above the cut flat, so a 50 Hz band is not changed", () => {
    const tone = testing.sine({ sampleRate: SR, durationSeconds: 10, frequency: 50, amplitude: 0.1 });
    const p = createAnalysisPipeline({ sampleRate: SR });
    const block = SR / 100;
    for (let at = 0; at + block <= tone.length; at += block) p.push(tone.subarray(at, at + block));
    // 0.1 peak is 0.0707 rms, -23.0 dBFS; the unweighted slow level must stay within a tenth of a dB.
    expect(p.frame().level.zSlowDbfs).toBeCloseTo(-23.01, 0);
  });
});
