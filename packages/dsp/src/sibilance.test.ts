import { describe, expect, it } from "vitest";
import { cascadeResponseDb, highpassSection, lowpassSection } from "./biquad";
import { createSibilanceMeter } from "./sibilance";
import { createRng, gaussian, sine } from "./testing";

const SR = 48000;

// The meter's two band filters, rebuilt here so expected values come from the filter
// responses and not from the meter's own output.
const sibSections = [highpassSection(5000, SR), highpassSection(5000, SR), lowpassSection(9000, SR), lowpassSection(9000, SR)];
const voiceSections = [highpassSection(300, SR), highpassSection(300, SR), lowpassSection(3000, SR), lowpassSection(3000, SR)];
const gainDb = (sections: typeof sibSections, f: number): number => cascadeResponseDb(sections, f, SR);

/** Power a white noise of unit density puts through a band: the integral of |H|^2 over frequency. */
function noisePower(sections: typeof sibSections): number {
  let sum = 0;
  for (let f = 5; f < SR / 2; f += 5) sum += Math.pow(10, gainDb(sections, f) / 10) * 5;
  return sum;
}

describe("sibilance meter", () => {
  it("reads equal-amplitude tones in the two bands as the filters' gains at those frequencies say", () => {
    const m = createSibilanceMeter(SR);
    const voice = sine({ sampleRate: SR, durationSeconds: 3, frequency: 1000, amplitude: 0.2 });
    const hiss = sine({ sampleRate: SR, durationSeconds: 3, frequency: 6700, amplitude: 0.2 });
    m.push(voice.map((v, i) => v + (hiss[i] as number)));
    const r = m.reading();
    expect(r.ratioDb).not.toBeNull();
    // 6.7 kHz sits 4 dB or so down inside the sibilance band, so equal tones read about -4.
    expect(r.ratioDb as number).toBeCloseTo(gainDb(sibSections, 6700) - gainDb(voiceSections, 1000), 0);
  });

  it("reads a tone 12 dB louder in the sibilance band as 12 dB plus the filters' gain difference", () => {
    const m = createSibilanceMeter(SR);
    const voice = sine({ sampleRate: SR, durationSeconds: 3, frequency: 1000, amplitude: 0.05 });
    const hiss = sine({ sampleRate: SR, durationSeconds: 3, frequency: 6700, amplitude: 0.2 });
    m.push(voice.map((v, i) => v + (hiss[i] as number)));
    expect(m.reading().ratioDb).toBeCloseTo(12.04 + gainDb(sibSections, 6700) - gainDb(voiceSections, 1000), 0);
  });

  it("reads white noise by the width of the two bands", () => {
    const rng = createRng(8);
    const m = createSibilanceMeter(SR);
    m.push(Float32Array.from({ length: SR * 6 }, () => 0.1 * gaussian(rng)));
    // The ratio of the two bands' noise bandwidths, integrated from the filter responses.
    const expected = 10 * Math.log10(noisePower(sibSections) / noisePower(voiceSections));
    expect(m.reading().ratioDb as number).toBeGreaterThan(expected - 0.7);
    expect(m.reading().ratioDb as number).toBeLessThan(expected + 0.7);
  });

  it("is far below zero for sound with no top end", () => {
    const m = createSibilanceMeter(SR);
    m.push(sine({ sampleRate: SR, durationSeconds: 3, frequency: 800, amplitude: 0.3 }));
    expect(m.reading().ratioDb as number).toBeLessThan(-50);
  });

  it("gives no ratio when there is no voice to compare against", () => {
    const m = createSibilanceMeter(SR);
    m.push(new Float32Array(SR * 2));
    expect(m.reading().ratioDb).toBeNull();
    const hissOnly = createSibilanceMeter(SR);
    hissOnly.push(sine({ sampleRate: SR, durationSeconds: 2, frequency: 6700, amplitude: 0.0005 }));
    expect(hissOnly.reading().ratioDb).toBeNull();
  });

  it("follows a change within about a second", () => {
    const m = createSibilanceMeter(SR);
    m.push(sine({ sampleRate: SR, durationSeconds: 3, frequency: 1000, amplitude: 0.2 }));
    const before = m.reading().ratioDb as number;
    const hiss = sine({ sampleRate: SR, durationSeconds: 2, frequency: 6700, amplitude: 0.4 });
    m.push(hiss.map((v, i) => v + 0.2 * Math.sin((2 * Math.PI * 1000 * i) / SR)));
    expect((m.reading().ratioDb as number) - before).toBeGreaterThan(8);
  });

  it("gives the same result however the input is cut into blocks", () => {
    const x = sine({ sampleRate: SR, durationSeconds: 2, frequency: 6000, amplitude: 0.1 });
    const whole = createSibilanceMeter(SR);
    whole.push(x);
    const cut = createSibilanceMeter(SR);
    for (let i = 0; i < x.length; i += 211) cut.push(x.subarray(i, i + 211));
    expect(cut.reading().sibilanceDb).toBeCloseTo(whole.reading().sibilanceDb, 9);
  });

  it("rejects a sample rate that cannot see 9 kHz", () => {
    expect(() => createSibilanceMeter(16000)).toThrow(RangeError);
  });
});
