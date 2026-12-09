import { describe, expect, it } from "vitest";
import { cascadeResponseDb, highpassSection, lowpassSection } from "./biquad";
import { createBandFilter } from "./band-filter";
import { createLowEndMeter } from "./low-end";
import { createRng, gaussian, sine } from "./testing";

const SR = 48000;
const subSections = [highpassSection(30, SR), highpassSection(30, SR), lowpassSection(80, SR), lowpassSection(80, SR)];

function kicks(seconds: number, everySeconds: number, amplitude = 0.4, frequency = 60): Float32Array {
  const out = new Float32Array(Math.round(SR * seconds));
  for (let t = everySeconds; t < seconds - 0.4; t += everySeconds) {
    const start = Math.round(t * SR);
    for (let i = 0; i < SR * 0.3; i++) {
      out[start + i] = (out[start + i] as number) + amplitude * Math.sin((2 * Math.PI * frequency * i) / SR) * Math.exp(-i / (SR * 0.06));
    }
  }
  return out;
}

function add(a: Float32Array, b: Float32Array): Float32Array {
  return a.map((v, i) => v + (b[i] as number));
}

describe("band filter", () => {
  it("is flat in the middle, 6 dB down at the edges and steep outside", () => {
    const sections = [
      highpassSection(100, SR), highpassSection(100, SR), lowpassSection(1000, SR), lowpassSection(1000, SR),
    ];
    expect(cascadeResponseDb(sections, 316, SR)).toBeCloseTo(0, 0);
    expect(cascadeResponseDb(sections, 100, SR)).toBeCloseTo(-6, 0);
    expect(cascadeResponseDb(sections, 1000, SR)).toBeCloseTo(-6, 0);
    expect(cascadeResponseDb(sections, 25, SR)).toBeLessThan(-24);
    expect(createBandFilter(100, 1000, SR)).toBeDefined();
  });

  it("rejects an inverted band", () => {
    expect(() => createBandFilter(1000, 100, SR)).toThrow(RangeError);
  });
});

describe("low end meter", () => {
  it("reads a steady 50 Hz tone at its level, with no kicks and no punch", () => {
    const m = createLowEndMeter(SR);
    m.push(sine({ sampleRate: SR, durationSeconds: 6, frequency: 50, amplitude: 0.3 }));
    const r = m.reading();
    // 0.3 amplitude is -13.0 dBFS, less the band filter's own loss at 50 Hz (a little over 2 dB,
    // since 30 and 80 Hz are only 6 dB down).
    const expected = -13.0 + cascadeResponseDb(subSections, 50, SR);
    expect(r.subDb).toBeGreaterThan(expected - 0.5);
    expect(r.subDb).toBeLessThan(expected + 0.5);
    expect(r.sustainedDb).toBeCloseTo(r.subDb, 0);
    expect(r.punchDb).toBeLessThan(2);
    expect(r.kickCount).toBe(0);
    expect(r.coveredSeconds).toBeCloseTo(3, 1);
  });

  it("counts every kick in a steady pattern, with a large punch over a quiet floor", () => {
    const m = createLowEndMeter(SR);
    m.push(kicks(10.5, 0.5));
    const r = m.reading();
    // Kicks at 0.5, 1.0 ... 10.0 s.
    expect(r.kickCount).toBe(20);
    expect(r.punchDb).toBeGreaterThan(20);
  });

  it("still counts kicks over sustained bass, and finds the bass as the floor", () => {
    // A kick has to rise 9 dB over the bass floor to count; one hidden under equally
    // loud bass cannot be told apart by level in this band, and punch reports that as small.
    const bass = sine({ sampleRate: SR, durationSeconds: 10.5, frequency: 45, amplitude: 0.05 });
    const m = createLowEndMeter(SR);
    m.push(add(bass, kicks(10.5, 0.5)));
    const r = m.reading();
    expect(r.kickCount).toBe(20);
    const floor = -26.02 + cascadeResponseDb(subSections, 45, SR);
    // The floor is the level exceeded 90% of the time, so it reads a little under the bass when the
    // tails of kicks cancel it for a moment. It must stay near the bass and far under the kicks.
    expect(r.sustainedDb).toBeGreaterThan(floor - 4.5);
    expect(r.sustainedDb).toBeLessThan(floor + 1.5);
    expect(r.peakDb - r.sustainedDb).toBeGreaterThan(10);
    expect(r.punchDb).toBeGreaterThan(10);
  });

  it("does not count sustained bass as kicks even when it starts loud", () => {
    const m = createLowEndMeter(SR);
    m.push(sine({ sampleRate: SR, durationSeconds: 8, frequency: 40, amplitude: 0.5 }));
    expect(m.reading().kickCount).toBe(0);
  });

  it("ignores everything outside the sub region", () => {
    const m = createLowEndMeter(SR);
    m.push(sine({ sampleRate: SR, durationSeconds: 4, frequency: 1000, amplitude: 0.5 }));
    expect(m.reading().subDb).toBeLessThan(-70);
    const low = createLowEndMeter(SR);
    low.push(sine({ sampleRate: SR, durationSeconds: 4, frequency: 15, amplitude: 0.5 }));
    expect(low.reading().subDb).toBeLessThan(-30);
  });

  it("does not take random room noise for kicks", () => {
    const rng = createRng(2);
    const m = createLowEndMeter(SR);
    m.push(Float32Array.from({ length: SR * 10 }, () => 0.05 * gaussian(rng)));
    expect(m.reading().kickCount).toBeLessThanOrEqual(1);
  });

  it("gives the same result however the input is cut into blocks", () => {
    const x = add(sine({ sampleRate: SR, durationSeconds: 5, frequency: 50, amplitude: 0.1 }), kicks(5, 0.5));
    const whole = createLowEndMeter(SR);
    whole.push(x);
    const cut = createLowEndMeter(SR);
    for (let i = 0; i < x.length; i += 333) cut.push(x.subarray(i, i + 333));
    expect(cut.reading()).toEqual(whole.reading());
  });

  it("is quiet and empty before any sound, and after reset", () => {
    const m = createLowEndMeter(SR);
    expect(m.reading().coveredSeconds).toBe(0);
    m.push(kicks(5, 0.5));
    m.reset();
    expect(m.reading().kickCount).toBe(0);
    expect(m.reading().coveredSeconds).toBe(0);
  });

  it("rejects a sample rate too low for the band", () => {
    expect(() => createLowEndMeter(1000)).toThrow(RangeError);
  });
});
