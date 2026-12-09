import { describe, expect, it } from "vitest";
import { createFeedbackDetector } from "./detector";
import type { FeedbackReport } from "./tracker";
import { feedbackTone, pinkNoise, sine } from "../testing";

const SR = 48000;

function detector() {
  return createFeedbackDetector({ sampleRate: SR, fftSize: 8192, hopSize: 960 });
}

/** Run a signal through the detector in 10 ms blocks and return every report. */
function runAll(signal: Float32Array): FeedbackReport[] {
  const d = detector();
  const reports: FeedbackReport[] = [];
  for (let i = 0; i < signal.length; i += 480) reports.push(...d.push(signal.subarray(i, i + 480)));
  return reports;
}

function add(target: Float32Array, source: Float32Array, atSample = 0): void {
  for (let i = 0; i < source.length && atSample + i < target.length; i++) {
    target[atSample + i] = (target[atSample + i] as number) + (source[i] as number);
  }
}

/** A note with overtones, as an instrument or voice makes: fundamental plus 5 harmonics falling 4 dB each. */
function note(frequency: number, seconds: number, amplitude: number, growthDbPerSecond = 0): Float32Array {
  const out = new Float32Array(Math.round(SR * seconds));
  for (let h = 1; h <= 6; h++) {
    const a = amplitude * Math.pow(10, (-4 * (h - 1)) / 20);
    const part =
      growthDbPerSecond === 0
        ? sine({ sampleRate: SR, durationSeconds: seconds, frequency: frequency * h, amplitude: a, phase: h })
        : feedbackTone({
            sampleRate: SR,
            durationSeconds: seconds,
            frequency: frequency * h,
            growthDbPerSecond,
            startAmplitude: a,
            ceilingAmplitude: 10,
          });
    add(out, part);
  }
  return out;
}

const bed = (seconds: number): Float32Array => pinkNoise({ sampleRate: SR, durationSeconds: seconds, rms: 0.05 });
const ringing = (reports: FeedbackReport[]): FeedbackReport | undefined => reports.find((r) => r.status === "ringing");

describe("feedback detector: the ring is caught", () => {
  // Real loops grow tens of dB per second or faster. A very slow ring has to be watched
  // for longer before its growth can be told from a swell, so it gets a longer allowance.
  it.each([
    [15, 1],
    [30, 1],
    [60, 1],
    [8, 1.5],
  ])("catches a %s dB/s ring within %s s of it starting", (growth, allowance) => {
    const onset = 2;
    const signal = bed(5);
    // The ring starts just as it clears the room noise in its own bin. How long a ring takes
    // to get that far depends on its growth rate and the room, not on the detector, so the
    // clock starts here: this measures the detector's delay, not the physics of the room.
    add(
      signal,
      feedbackTone({ sampleRate: SR, durationSeconds: 3, frequency: 2500, growthDbPerSecond: growth, startAmplitude: 0.02, ceilingAmplitude: 0.4 }),
      onset * SR,
    );
    const hit = ringing(runAll(signal));
    expect(hit).toBeDefined();
    expect((hit?.timeSeconds as number) - onset).toBeLessThan(allowance);
    expect(hit?.timeSeconds as number).toBeGreaterThan(onset);
    expect(hit?.tones[0]?.frequency).toBeCloseTo(2500, -1);
  });

  it("stays on a ring that has stopped growing", () => {
    const signal = bed(6);
    add(signal, feedbackTone({ sampleRate: SR, durationSeconds: 4, frequency: 1800, growthDbPerSecond: 25, startAmplitude: 0.005, ceilingAmplitude: 0.3 }), 2 * SR);
    expect(runAll(signal).at(-1)?.status).toBe("ringing");
  });
});

describe("feedback detector: music and noise are left alone", () => {
  const never = (signal: Float32Array): void => {
    expect(ringing(runAll(signal))).toBeUndefined();
  };

  it("room noise alone", () => never(bed(15)));

  it("a held note with overtones", () => {
    const s = bed(8);
    add(s, note(440, 8, 0.1));
    never(s);
  });

  it("a held chord", () => {
    const s = bed(8);
    for (const f of [261.63, 329.63, 392]) add(s, note(f, 8, 0.07));
    never(s);
  });

  it("a note that swells 12 dB/s while its overtones swell with it", () => {
    const s = bed(6);
    add(s, note(330, 4, 0.01, 12), SR);
    never(s);
  });

  it("a held pure tone that is not growing (it may be watched, but it is not ringing)", () => {
    const s = bed(8);
    add(s, sine({ sampleRate: SR, durationSeconds: 8, frequency: 1000, amplitude: 0.1 }));
    const reports = runAll(s);
    expect(ringing(reports)).toBeUndefined();
    expect(reports.at(-1)?.status).toBe("watching");
  });

  it("a pure tone with vibrato", () => {
    const s = bed(8);
    const vib = new Float32Array(8 * SR);
    let phase = 0;
    for (let i = 0; i < vib.length; i++) {
      phase += (2 * Math.PI * (1000 + 15 * Math.sin((2 * Math.PI * 5.5 * i) / SR))) / SR;
      vib[i] = 0.1 * Math.sin(phase);
    }
    add(s, vib);
    never(s);
  });
});
