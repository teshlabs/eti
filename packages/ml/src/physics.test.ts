import { describe, expect, it } from "vitest";
import { emptyFrame, instrumentNode, type InstrumentFrame } from "./instruments";
import { talkingDrumGlide, withPhysics } from "./physics";

const RATE = 16000;

/** A struck, decaying tone whose pitch moves from `fromHz` to `toHz` over `glideSeconds`, after silence. */
function strike(fromHz: number, toHz: number, glideSeconds: number, seconds = 0.96): Float32Array {
  const out = new Float32Array(Math.round(seconds * RATE));
  const start = Math.round(0.2 * RATE);
  let phase = 0;
  for (let i = start; i < out.length; i++) {
    const t = (i - start) / RATE;
    const hz = t < glideSeconds ? fromHz * Math.pow(toHz / fromHz, t / glideSeconds) : toHz;
    phase += (2 * Math.PI * hz) / RATE;
    out[i] = 0.8 * Math.exp(-t * 4) * Math.sin(phase);
  }
  return out;
}

/** A held tone with a 6 Hz vibrato of plus or minus 100 cents: glides, but returns, and is not struck. */
function vibrato(): Float32Array {
  const out = new Float32Array(Math.round(0.96 * RATE));
  let phase = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / RATE;
    const hz = 220 * Math.pow(2, Math.sin(2 * Math.PI * 6 * t) / 12);
    phase += (2 * Math.PI * hz) / RATE;
    out[i] = 0.5 * Math.min(1, t * 2) * Math.sin(phase);
  }
  return out;
}

function frameWith(ids: string[]): InstrumentFrame {
  const base = emptyFrame(1, false);
  return { ...base, playing: ids.map((id, k) => ({ id, depth: instrumentNode(id)?.depth ?? "family", confidence: 0.9 - k * 0.1, levelDb: null, calibrated: true })) };
}

describe("talkingDrumGlide", () => {
  it("scores a squeezed stroke that rises five semitones", () => {
    expect(talkingDrumGlide(strike(150, 150 * Math.pow(2, 5 / 12), 0.2), RATE)).toBeGreaterThan(0.5);
  });

  it("gives a tom that holds its pitch nothing", () => {
    expect(talkingDrumGlide(strike(120, 120, 0.2), RATE)).toBe(0);
  });

  it("gives silence and a vibrato nothing", () => {
    expect(talkingDrumGlide(new Float32Array(RATE), RATE)).toBe(0);
    expect(talkingDrumGlide(vibrato(), RATE)).toBeLessThan(0.2);
  });
});

describe("withPhysics", () => {
  it("names a talking drum inside heard percussion when the glide passes", () => {
    const out = withPhysics(frameWith(["percussion", "electric-bass"]), { talkingDrum: 0.7 }, 0.5);
    expect(out.playing.map((d) => d.id)).toContain("talking-drum");
    expect(out.playing.map((d) => d.id)).not.toContain("percussion");
  });

  it("never names it without something struck, below the cutoff, or when switched off", () => {
    expect(withPhysics(frameWith(["lead-vocal"]), { talkingDrum: 0.9 }, 0.5).playing.map((d) => d.id)).not.toContain("talking-drum");
    expect(withPhysics(frameWith(["percussion"]), { talkingDrum: 0.4 }, 0.5).playing.map((d) => d.id)).not.toContain("talking-drum");
    const off = frameWith(["percussion"]);
    expect(withPhysics(off, { talkingDrum: 1 }, null)).toBe(off);
  });

  it("leaves a frame that already names a talking drum alone", () => {
    const f = frameWith(["talking-drum"]);
    expect(withPhysics(f, { talkingDrum: 1 }, 0.5)).toBe(f);
  });
});
