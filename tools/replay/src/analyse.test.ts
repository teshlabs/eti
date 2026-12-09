import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { testing } from "@eti/dsp";
import { analyse } from "./analyse";
import { parseWav, toMono } from "./wav";

const SR = 48000;

/** A stand-in for a service: room noise, a held chord, and kick hits, no ring. */
function service(seconds: number): Float32Array {
  const x = testing.pinkNoise({ sampleRate: SR, durationSeconds: seconds, rms: 0.03 });
  for (const f of [220, 277.2, 329.6]) {
    const chord = testing.sine({ sampleRate: SR, durationSeconds: seconds, frequency: f, amplitude: 0.03 });
    for (let i = 0; i < x.length; i++) x[i] = (x[i] ?? 0) + (chord[i] ?? 0);
  }
  // A kick is a low sine that dies away quickly.
  const kick = testing.sine({ sampleRate: SR, durationSeconds: 0.4, frequency: 60, amplitude: 0.3 });
  for (let i = 0; i < kick.length; i++) kick[i] = (kick[i] ?? 0) * Math.exp(-i / SR / 0.08);
  for (let t = 1; t < seconds - 1; t += 0.5) {
    const at = Math.round(t * SR);
    for (let i = 0; i < kick.length; i++) x[at + i] = (x[at + i] ?? 0) + (kick[i] ?? 0);
  }
  return x;
}

describe("analyse over a synthetic service", () => {
  it("raises no ring and no guard problem on a normal service", () => {
    const summary = analyse(service(30), SR);
    expect(summary.rings).toEqual([]);
    expect(summary.guardEpisodes).toEqual([]);
    expect(summary.lowConfidenceShare).toBe(0);
  });

  it.each([
    [2500, 20],
    [1250, 15],
  ])("catches a %i Hz ring growing at %i dB/s within a second", (frequency, growth) => {
    const x = service(30);
    // The ring starts at the level of the room noise, so the clock starts when it can first
    // be told apart; a tone buried below the noise takes longer by physics, not by the tracker.
    const onset = 15;
    const ring = testing.feedbackTone({
      sampleRate: SR,
      durationSeconds: 6,
      frequency,
      startAmplitude: 0.03,
      growthDbPerSecond: growth,
      ceilingAmplitude: 0.3,
    });
    for (let i = 0; i < ring.length; i++) x[onset * SR + i] = (x[onset * SR + i] ?? 0) + (ring[i] ?? 0);

    const summary = analyse(x, SR);
    expect(summary.rings).toHaveLength(1);
    const found = summary.rings[0];
    expect(found?.startSeconds).toBeGreaterThanOrEqual(onset);
    expect(found?.startSeconds).toBeLessThanOrEqual(onset + 1);
    expect(Math.abs((found?.frequency ?? 0) - frequency)).toBeLessThan(frequency * 0.03);
  });

  it("reports clipping as a guard problem with its time", () => {
    const x = service(10);
    for (let i = 5 * SR; i < 5 * SR + 2000; i++) x[i] = i % 2 === 0 ? 1 : -1;
    const summary = analyse(x, SR);
    const clip = summary.guardEpisodes.find((g) => g.issue === "clipping");
    expect(clip).toBeDefined();
    expect(clip?.startSeconds).toBeGreaterThan(4.9);
    expect(clip?.startSeconds).toBeLessThan(5.5);
  });
});

// Real recordings are downloaded with `npm -w @eti/replay run fetch -- all` and are
// never in the repository, so CI skips this block with a clear message.
const RECORDINGS = join(import.meta.dirname, "..", "..", "..", ".recordings");
const files = existsSync(RECORDINGS) ? readdirSync(RECORDINGS).filter((f) => f.endsWith(".wav")) : [];

describe.skipIf(files.length === 0)(`real recordings (${files.length} found in .recordings)`, () => {
  for (const file of files) {
    // File names carry the label: eti_YYYY-MM-DD_HHMM_<label>_pNofM.wav
    const label = /_(service|ring-test|other)_p\d+of\d+\.wav$/.exec(file)?.[1] ?? "other";
    if (label === "other") continue;
    it(`${file}: ${label === "service" ? "no false ring" : "ring is caught"}`, { timeout: 600_000 }, () => {
      const wav = parseWav(new Uint8Array(readFileSync(join(RECORDINGS, file))));
      const summary = analyse(toMono(wav), wav.sampleRate);
      if (label === "service") expect(summary.rings).toEqual([]);
      else expect(summary.rings.length).toBeGreaterThan(0);
    });
  }
});

describe.runIf(files.length === 0)("real recordings", () => {
  it.skip("none found in .recordings; run `npm -w @eti/replay run fetch -- all` to check real services", () => {});
});

describe("formatSummary", () => {
  it("lists episodes with times and says plainly when there are none", async () => {
    const { formatSummary } = await import("./analyse");
    const base = { audioSeconds: 90, elapsedSeconds: 1, frames: 900, lowConfidenceShare: 0.0125, maxALevelDbfs: -12.34 };
    const none = formatSummary({ ...base, rings: [], guardEpisodes: [] });
    expect(none).toContain("Ringing episodes: 0");
    expect(none).toContain("Guard problems: 0");
    const some = formatSummary({
      ...base,
      rings: [{ startSeconds: 75.2, endSeconds: 80, frequency: 2501.4 }],
      guardEpisodes: [{ issue: "clipping", startSeconds: 5, endSeconds: 5.5 }],
    });
    expect(some).toContain("1:15.2 to 1:20.0 at 2501 Hz");
    expect(some).toContain("clipping: 0:05.0 to 0:05.5");
    expect(some).toContain("Low confidence for 1.3%");
  });
});
