import { describe, expect, it } from "vitest";
import { createSpectrumAnalyser } from "../spectrum";
import { createRng, gaussian, pinkNoise, sine } from "../testing";
import { RATIO_CAP_DB, findPeaks } from "./peaks";

const SR = 48000;
const N = 8192;
const BIN = SR / N;

function spectrumOf(x: Float32Array): Float64Array {
  return createSpectrumAnalyser(N).analyse(x.subarray(0, N)).slice();
}

function mix(...parts: Float32Array[]): Float32Array {
  const out = new Float32Array(N);
  for (const p of parts) for (let i = 0; i < N; i++) out[i] = (out[i] as number) + (p[i] as number);
  return out;
}

const tone = (frequency: number, amplitude: number): Float32Array =>
  sine({ sampleRate: SR, durationSeconds: 0.5, frequency, amplitude });

describe("findPeaks on a single tone", () => {
  it.each([1000, 1003.7, 2500.2, 4000 + BIN / 2])("finds %s Hz to within a twentieth of a bin", (f) => {
    const [top] = findPeaks(spectrumOf(tone(f, 0.5)), { sampleRate: SR });
    expect(Math.abs((top?.frequency as number) - f)).toBeLessThan(BIN / 20 + 0.05);
  });

  it("reports the tone's own level in dBFS", () => {
    const [top] = findPeaks(spectrumOf(tone(1000, 0.5)), { sampleRate: SR });
    expect(top?.levelDb).toBeCloseTo(-9.03, 0);
  });

  it("gives a clean tone high ratios on all three measures", () => {
    const [top] = findPeaks(spectrumOf(tone(1000, 0.5)), { sampleRate: SR });
    expect(top?.peakToAverageDb).toBeGreaterThan(30);
    expect(top?.peakToNeighbourDb).toBeGreaterThan(40);
    expect(top?.peakToHarmonicDb).toBeGreaterThan(40);
  });

  it("returns one peak for one tone, not its sidelobes", () => {
    const peaks = findPeaks(spectrumOf(tone(1000, 0.5)), { sampleRate: SR });
    const strong = peaks.filter((p) => p.levelDb > -60);
    expect(strong).toHaveLength(1);
  });
});

describe("findPeaks on harmonic sounds", () => {
  it("measures against the second strongest partial: 2nd 6 dB down and 3rd 12 dB down give near 12 dB", () => {
    const x = mix(tone(500, 0.4), tone(1000, 0.2), tone(1500, 0.1));
    const [top] = findPeaks(spectrumOf(x), { sampleRate: SR });
    expect(top?.frequency).toBeCloseTo(500, 0);
    expect(top?.peakToHarmonicDb).toBeGreaterThan(10.5);
    expect(top?.peakToHarmonicDb).toBeLessThan(13);
  });

  it("does not tie a tone to an instrument on one line at a related pitch alone", () => {
    // A second ring of the same loop, or one stray line in a full band, sits at some ratio to a ring.
    const x = mix(tone(1500, 0.4), tone(1714.3, 0.3));
    const [top] = findPeaks(spectrumOf(x), { sampleRate: SR });
    expect(top?.frequency).toBeCloseTo(1500, 0);
    expect(top?.peakToHarmonicDb).toBeGreaterThan(40);
  });

  it("ties a note's 7th partial to its note through the partials either side", () => {
    const f0 = 200;
    const x = mix(...[5, 6, 7, 8, 9].map((h) => tone(h * f0, h === 7 ? 0.4 : 0.25)));
    const seventh = findPeaks(spectrumOf(x), { sampleRate: SR }).find((p) => Math.abs(p.frequency - 1400) < 5);
    expect(seventh?.peakToHarmonicDb).toBeLessThan(10);
  });

  it("gives a note with strong overtones a much lower peak-to-harmonic ratio than a pure tone", () => {
    const pure = findPeaks(spectrumOf(tone(440, 0.4)), { sampleRate: SR })[0];
    const note = findPeaks(spectrumOf(mix(tone(440, 0.4), tone(880, 0.35), tone(1320, 0.3))), { sampleRate: SR })[0];
    expect((pure?.peakToHarmonicDb as number) - (note?.peakToHarmonicDb as number)).toBeGreaterThan(30);
  });

  it("treats a tone with no harmonic under Nyquist as harmonic-free", () => {
    const [top] = findPeaks(spectrumOf(tone(11000, 0.4)), { sampleRate: SR, maxHz: 12000 });
    expect(top?.peakToHarmonicDb).toBe(RATIO_CAP_DB);
  });

  it("sees the fundamental under a note's top partial", () => {
    // The 6th partial of 330 Hz has nothing above it, but its fundamental is sounding.
    const x = mix(tone(330, 0.3), tone(660, 0.2), tone(990, 0.15), tone(1320, 0.1), tone(1650, 0.08), tone(1980, 0.05));
    const top = findPeaks(spectrumOf(x), { sampleRate: SR }).find((p) => Math.abs(p.frequency - 1980) < 3);
    expect(top?.peakToHarmonicDb).toBeLessThan(20);
  });

  it("is not fooled by the skirt of an unrelated note near a subharmonic", () => {
    // 1250 Hz has its 1/6 subharmonic at 208.3 Hz. A held 220 Hz note is two bins away: close
    // enough that its skirt reached the old three-bin search, hiding a real ring. It is not
    // a line at 208 Hz, so the tone must still read as harmonic-free.
    const x = mix(tone(1250, 0.1), tone(220, 0.03));
    const top = findPeaks(spectrumOf(x), { sampleRate: SR }).find((p) => Math.abs(p.frequency - 1250) < 3);
    expect(top?.peakToHarmonicDb).toBeGreaterThan(40);
  });

  it("does not count a harmonic that is only room noise", () => {
    const rng = createRng(9);
    const x = mix(tone(1000, 0.2), Float32Array.from({ length: N }, () => 0.02 * gaussian(rng)));
    const top = findPeaks(spectrumOf(x), { sampleRate: SR })[0];
    expect(top?.peakToHarmonicDb).toBeGreaterThan(40);
  });
});

describe("findPeaks on a wide peak", () => {
  it("gives a narrow-band noise burst a much lower peak-to-neighbour ratio than a tone", () => {
    // Noise about 100 Hz wide around 1 kHz, built as a sum of close sines with random phases.
    // It must be wider than the window's own main lobe (about 23 Hz here), or no
    // neighbour measure could tell it from a tone.
    const rng = createRng(3);
    const parts: Float32Array[] = [];
    for (let f = 950; f <= 1050; f += 1.7) {
      parts.push(sine({ sampleRate: SR, durationSeconds: 0.5, frequency: f, amplitude: 0.02, phase: rng() * 6.28 }));
    }
    const wide = findPeaks(spectrumOf(mix(...parts)), { sampleRate: SR })[0];
    const narrow = findPeaks(spectrumOf(tone(1000, 0.3)), { sampleRate: SR })[0];
    expect((narrow?.peakToNeighbourDb as number) - (wide?.peakToNeighbourDb as number)).toBeGreaterThan(20);
  });
});

describe("findPeaks on noise", () => {
  it("finds only weak, unremarkable peaks in white noise", () => {
    const rng = createRng(11);
    const x = Float32Array.from({ length: N }, () => 0.1 * gaussian(rng));
    for (const p of findPeaks(spectrumOf(x), { sampleRate: SR })) {
      expect(p.peakToNeighbourDb).toBeLessThan(15);
      expect(p.peakToAverageDb).toBeLessThan(20);
    }
  });

  it("finds only unremarkable peaks in pink noise", () => {
    const x = pinkNoise({ sampleRate: SR, durationSeconds: 1, rms: 0.1 });
    for (const p of findPeaks(spectrumOf(x), { sampleRate: SR })) expect(p.peakToNeighbourDb).toBeLessThan(18);
  });
});

describe("findPeaks selection", () => {
  it("orders peaks loudest first and finds both of two tones", () => {
    const peaks = findPeaks(spectrumOf(mix(tone(700, 0.1), tone(3000, 0.4))), { sampleRate: SR });
    expect(peaks[0]?.frequency).toBeCloseTo(3000, 0);
    expect(peaks[1]?.frequency).toBeCloseTo(700, 0);
  });

  it("ignores tones outside the range", () => {
    const peaks = findPeaks(spectrumOf(tone(60, 0.5)), { sampleRate: SR, minHz: 100 });
    expect(peaks.every((p) => p.frequency >= 100)).toBe(true);
    expect(peaks.filter((p) => p.levelDb > -40)).toHaveLength(0);
  });

  it("keeps at most maxPeaks", () => {
    const rng = createRng(5);
    const x = Float32Array.from({ length: N }, () => 0.1 * gaussian(rng));
    expect(findPeaks(spectrumOf(x), { sampleRate: SR, maxPeaks: 3 })).toHaveLength(3);
  });

  it("returns nothing for silence", () => {
    expect(findPeaks(new Float64Array(N / 2 + 1), { sampleRate: SR })).toEqual([]);
  });
});

describe("findPeaks harmonicsOnlyAbove", () => {
  const gate = { neighbourDb: 20, averageDb: 12 };

  it("measures a tone that clears the bars exactly as without the gate", () => {
    const x = mix(tone(1000, 0.3), tone(2000, 0.15), tone(3000, 0.07), pinkNoise({ sampleRate: SR, durationSeconds: 0.5, rms: 0.01 }));
    const s = spectrumOf(x);
    const plain = findPeaks(s, { sampleRate: SR });
    const gated = findPeaks(s, { sampleRate: SR, harmonicsOnlyAbove: gate });
    expect(gated.map((p) => p.bin)).toEqual(plain.map((p) => p.bin));
    for (let i = 0; i < plain.length; i++) {
      const p = plain[i] as (typeof plain)[number];
      const g = gated[i] as (typeof gated)[number];
      if (p.peakToNeighbourDb >= gate.neighbourDb && p.peakToAverageDb >= gate.averageDb) expect(g.peakToHarmonicDb).toBe(p.peakToHarmonicDb);
      else expect(g.peakToHarmonicDb).toBeNaN();
    }
    expect(gated[0]?.peakToHarmonicDb).not.toBeNaN();
  });

  it("skips the harmonic figure on noise peaks that cannot pass", () => {
    const x = pinkNoise({ sampleRate: SR, durationSeconds: 1, rms: 0.1 });
    const peaks = findPeaks(spectrumOf(x), { sampleRate: SR, harmonicsOnlyAbove: gate });
    expect(peaks.length).toBeGreaterThan(0);
    for (const p of peaks) expect(p.peakToHarmonicDb).toBeNaN();
  });
});
