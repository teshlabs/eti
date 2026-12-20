import { describe, expect, it } from "vitest";
import { createBiquad, lowpassSection, testing } from "@eti/dsp";
import { createListenGuard, type GuardReport } from "./guard";

const SR = 48000;
const { pinkNoise, sine, createRng } = testing;

/** Run a signal through a guard in 10 ms blocks, returning every report with its time. */
function run(signal: Float32Array, guard = createListenGuard(SR)): Array<GuardReport & { t: number }> {
  const out: Array<GuardReport & { t: number }> = [];
  for (let i = 0; i + 480 <= signal.length; i += 480) {
    out.push({ ...guard.process(signal.subarray(i, i + 480)), t: (i + 480) / SR });
  }
  return out;
}

const bed = (seconds: number, rms = 0.05): Float32Array => pinkNoise({ sampleRate: SR, durationSeconds: seconds, rms });

function concat(...parts: Float32Array[]): Float32Array {
  const out = new Float32Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

const issuesAt = (reports: Array<GuardReport & { t: number }>, t: number): string[] =>
  (reports.find((r) => r.t >= t) as GuardReport).issues;

describe("listen guard: clean input", () => {
  it("is fully confident in steady room noise", () => {
    const reports = run(bed(20));
    expect(reports.every((r) => r.issues.length === 0 && r.confidence === 1)).toBe(true);
  });

  it("is fully confident in loud music-like sound just under full scale", () => {
    const reports = run(sine({ sampleRate: SR, durationSeconds: 3, frequency: 1000, amplitude: 0.95 }));
    expect(reports.every((r) => r.issues.length === 0)).toBe(true);
  });

  it("reports the block level", () => {
    const [first] = run(sine({ sampleRate: SR, durationSeconds: 0.1, frequency: 1000, amplitude: 0.5 }));
    expect(first?.levelDbfs).toBeCloseTo(-9.03, 1);
  });
});

describe("listen guard: clipping", () => {
  const clipped = (): Float32Array => {
    const x = sine({ sampleRate: SR, durationSeconds: 1, frequency: 200, amplitude: 2 });
    return x.map((v) => Math.max(-1, Math.min(1, v)));
  };

  it("flags a hard-clipped signal in the first block and cuts confidence", () => {
    const [first] = run(clipped());
    expect(first?.issues).toContain("clipping");
    expect(first?.confidence).toBeLessThanOrEqual(0.3);
  });

  it("keeps measuring when only the loudest peaks touch the ceiling, as in a loud church", () => {
    // Loud room sound with a drum hit twice a second whose peak sits on the ceiling for 3 ms: real
    // in a loud hall heard from a seat, and the level and spectrum still read true.
    const x = bed(4, 0.2);
    for (let at = SR / 4; at < x.length; at += SR / 2) for (let i = 0; i < 0.003 * SR; i++) x[at + i] = 1;
    const reports = run(x);
    expect(reports.some((r) => r.issues.includes("clipping"))).toBe(false);
    const late = reports.filter((r) => r.t > 1.5);
    expect(late.every((r) => (r.clipFraction ?? 0) > 0 && (r.clipFraction ?? 0) < 0.01)).toBe(true);
    // A little less sure, never stopped.
    expect(Math.min(...late.map((r) => r.confidence))).toBeGreaterThanOrEqual(0.85);
  });

  it("calls sustained overload clipping, as when someone sings into the microphone", () => {
    // A voice into the mic from a few centimetres: on the ceiling for a large share of every cycle.
    const reports = run(sine({ sampleRate: SR, durationSeconds: 2, frequency: 220, amplitude: 1.5 }).map((v) => Math.max(-1, Math.min(1, v))));
    expect(reports.filter((r) => r.t > 0.05).every((r) => r.issues.includes("clipping"))).toBe(true);
    expect(reports.filter((r) => r.t > 0.6).every((r) => (r.clipFraction ?? 0) > 0.3)).toBe(true);
  });

  it("holds the flag for a second after the clipping stops, then clears", () => {
    const reports = run(concat(clipped(), bed(3)));
    expect(issuesAt(reports, 1.5)).toContain("clipping");
    expect(issuesAt(reports, 2.5)).not.toContain("clipping");
  });
});

describe("listen guard: silence", () => {
  it("flags a dead input after a second, not before", () => {
    const reports = run(new Float32Array(SR * 3));
    expect(issuesAt(reports, 0.5)).not.toContain("silent");
    expect(issuesAt(reports, 1.5)).toContain("silent");
    expect(reports.at(-1)?.confidence).toBe(0);
  });

  it("does not call a quiet room silent", () => {
    const reports = run(bed(5, 0.003)); // about -50 dBFS
    expect(reports.some((r) => r.issues.includes("silent"))).toBe(false);
  });

  it("recovers when sound returns", () => {
    const reports = run(concat(new Float32Array(SR * 2), bed(2)));
    expect(reports.at(-1)?.issues).toEqual([]);
  });
});

describe("listen guard: handling noise", () => {
  /** Slow thumps of a hand on the phone: bursts of 6 to 15 Hz. */
  function thumps(seconds: number): Float32Array {
    const out = new Float32Array(SR * seconds);
    const rng = createRng(4);
    for (let start = 0; start < out.length - SR; start += Math.round(SR * (0.4 + rng() * 0.4))) {
      const f = 6 + rng() * 9;
      for (let i = 0; i < SR * 0.3; i++) {
        out[start + i] = (out[start + i] as number) + 0.5 * Math.sin((2 * Math.PI * f * i) / SR) * Math.exp(-i / (SR * 0.1));
      }
    }
    return out;
  }

  it("flags a phone being handled", () => {
    const x = bed(6);
    const t = thumps(6);
    for (let i = 0; i < x.length; i++) x[i] = (x[i] as number) + (t[i] as number);
    const reports = run(x);
    expect(reports.some((r) => r.issues.includes("handling"))).toBe(true);
    expect(reports.find((r) => r.issues.includes("handling"))?.confidence).toBeLessThanOrEqual(0.2);
  });

  it("does not flag kick drums, which sit at 50 to 100 Hz", () => {
    const x = bed(8);
    for (let beat = 0; beat < 8 * 2; beat++) {
      const start = Math.round(beat * 0.5 * SR);
      for (let i = 0; i < SR * 0.25; i++) {
        x[start + i] = (x[start + i] as number) + 0.4 * Math.sin((2 * Math.PI * 60 * i) / SR) * Math.exp(-i / (SR * 0.06));
      }
    }
    expect(run(x).some((r) => r.issues.includes("handling"))).toBe(false);
  });

  it("clears a second after the handling stops", () => {
    const x = bed(8);
    const t = thumps(3);
    for (let i = 0; i < t.length; i++) x[i] = (x[i] as number) + (t[i] as number);
    const reports = run(x);
    expect(issuesAt(reports, 7)).not.toContain("handling");
  });

  // Daniel, 18 Dec 2026: a quiet room with a generator or air conditioner outside read as "being moved".
  it("does not flag a steady low rumble such as a generator or air conditioner", () => {
    const rng = createRng(9);
    const x = new Float32Array(SR * 10);
    for (let i = 0; i < x.length; i++) {
      // A small generator's engine fires about 25 times a second; quiet hiss over it.
      x[i] = 0.05 * Math.sin((2 * Math.PI * 12.5 * i) / SR) + 0.03 * Math.sin((2 * Math.PI * 25 * i) / SR) + 0.001 * (rng() * 2 - 1);
    }
    expect(run(x).some((r) => r.issues.includes("handling"))).toBe(false);
  });

  it("still flags a knock on a phone sitting in a rumbling room", () => {
    const x = new Float32Array(SR * 10);
    for (let i = 0; i < x.length; i++) x[i] = 0.05 * Math.sin((2 * Math.PI * 12.5 * i) / SR);
    const start = 6 * SR;
    for (let i = 0; i < SR * 0.3; i++) x[start + i] = (x[start + i] as number) + 0.6 * Math.sin((2 * Math.PI * 8 * i) / SR) * Math.exp(-i / (SR * 0.1));
    const reports = run(x);
    expect(reports.filter((r) => r.t < 5.5).some((r) => r.issues.includes("handling"))).toBe(false);
    expect(reports.filter((r) => r.t >= 6 && r.t < 7.5).some((r) => r.issues.includes("handling"))).toBe(true);
  });
});

describe("listen guard: covered microphone", () => {
  /** What a hand or a pocket does to a mic: the top end falls away. */
  function muffle(x: Float32Array): Float32Array {
    const stages = [1200, 1200, 1200].map((f) => createBiquad(lowpassSection(f, SR)));
    const out = Float32Array.from(x);
    for (const s of stages) s.process(out, out);
    // Make up the level, so only the colour changes and the guard cannot cheat on loudness.
    const gain = 4;
    return out.map((v) => v * gain);
  }

  it("flags the top end vanishing from a room that had it", () => {
    const open = bed(20);
    const closed = muffle(bed(8));
    const reports = run(concat(open, closed));
    expect(issuesAt(reports, 19)).not.toContain("covered");
    const hit = reports.find((r) => r.issues.includes("covered"));
    expect(hit).toBeDefined();
    expect((hit?.t as number) - 20).toBeLessThan(4);
    expect(hit?.confidence).toBeLessThanOrEqual(0.2);
  });

  it("clears when the mic is uncovered", () => {
    const reports = run(concat(bed(20), muffle(bed(5)), bed(6)));
    expect(reports.at(-1)?.issues).not.toContain("covered");
  });

  it("is not fooled by the whole room getting quieter", () => {
    const reports = run(concat(bed(15), bed(10, 0.005)));
    expect(reports.some((r) => r.issues.includes("covered"))).toBe(false);
  });

  it("does not trigger on a moderate change in colour, such as a bass-heavy song following a bright one", () => {
    const dark = bed(10).map((v, i) => 0.7 * v + 0.3 * Math.sin((2 * Math.PI * 80 * i) / SR));
    const reports = run(concat(bed(15), Float32Array.from(dark)));
    expect(reports.some((r) => r.issues.includes("covered"))).toBe(false);
  });

  /** Voiced speech: harmonics of 140 Hz falling away up to 5 kHz, little above it. */
  function voice(seconds: number, amplitude = 0.05): Float32Array {
    const out = new Float32Array(SR * seconds);
    for (let k = 1; 140 * k < 5000; k++) {
      const a = amplitude / k;
      for (let i = 0; i < out.length; i++) out[i] = (out[i] as number) + a * Math.sin((2 * Math.PI * 140 * k * i) / SR + k);
    }
    return out;
  }

  /** A fan or a phone's own hiss: flat noise, bright compared with music. */
  function hiss(seconds: number, amplitude: number): Float32Array {
    const rng = createRng(21);
    return Float32Array.from({ length: SR * seconds }, () => amplitude * (rng() * 2 - 1));
  }

  // Daniel, 18 Dec 2026: in a quiet room, talking near the phone read as "mic may be covered".
  it("does not call the mic covered when someone starts talking in a quiet room with a fan", () => {
    const quiet = hiss(20, 0.02);
    const talking = concat(hiss(8, 0.02));
    const v = voice(8);
    for (let i = 0; i < talking.length; i++) talking[i] = (talking[i] as number) + (v[i] as number);
    const reports = run(concat(quiet, talking));
    expect(reports.some((r) => r.issues.includes("covered"))).toBe(false);
  });

  it("does not call the mic covered when the music stops and someone speaks", () => {
    const reports = run(concat(bed(20), voice(8)));
    expect(reports.some((r) => r.issues.includes("covered"))).toBe(false);
  });

  it("still flags a mic covered in a quiet room with a fan", () => {
    const reports = run(concat(hiss(20, 0.02), muffle(hiss(8, 0.02))));
    expect(reports.some((r) => r.issues.includes("covered"))).toBe(true);
  });

  it("does not judge during the first seconds, when it has no baseline yet", () => {
    const reports = run(muffle(bed(4)));
    expect(reports.some((r) => r.issues.includes("covered"))).toBe(false);
  });
});

describe("listen guard: general", () => {
  it("takes blocks of any size", () => {
    const g = createListenGuard(SR);
    expect(g.process(new Float32Array(0)).confidence).toBe(1);
    expect(g.process(bed(0.01).subarray(0, 77)).issues).toEqual([]);
  });

  it("reset forgets a clipping hold", () => {
    const g = createListenGuard(SR);
    g.process(new Float32Array(480).fill(1));
    expect(g.process(new Float32Array(480).fill(1)).issues).toContain("clipping");
    g.reset();
    expect(g.process(bed(0.01)).issues).toEqual([]);
  });

  it("rejects a bad sample rate", () => {
    expect(() => createListenGuard(0)).toThrow(RangeError);
  });
});
