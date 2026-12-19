import { describe, expect, it } from "vitest";
import type { Activity } from "./activity";
import type { InstrumentDetection, InstrumentFrame } from "./instruments";
import { createSteadyHearing } from "./steady-hearing";

const HOP = 0.48;

const det = (id: string, confidence: number, depth: InstrumentDetection["depth"] = "instrument"): InstrumentDetection => ({ id, depth, confidence, levelDb: null, calibrated: true });

function frame(t: number, playing: InstrumentDetection[], heard: Activity = "music"): InstrumentFrame {
  return { timeSeconds: t, playing, unsure: [], unknown: false, heard };
}

/** A deterministic stand-in for random: the same sequence on every run. */
function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

/** How many times the set of names on screen changes, the flicker a volunteer sees. */
function changes(frames: InstrumentFrame[]): number {
  let n = 0;
  let before = "";
  for (const f of frames) {
    const now = f.playing.map((d) => d.id).join(",");
    if (now !== before) n++;
    before = now;
  }
  return n;
}

/**
 * Daniel's test, 19 Dec 2026, as the recogniser saw it: five parts playing for a minute, each named
 * in only 40 to 70 percent of the half-second views, plus an occasional wrong name for one view,
 * and now and then a single view read as room noise in a rest.
 */
function flickeringMinute(seed: number): InstrumentFrame[] {
  const r = rng(seed);
  const parts: Array<[string, number]> = [["kit", 0.55], ["acoustic-piano", 0.6], ["lead-vocal", 0.7], ["backing-vocals", 0.45], ["choir", 0.4]];
  const out: InstrumentFrame[] = [];
  for (let i = 0; i < Math.round(60 / HOP); i++) {
    const playing = parts.filter(([, p]) => r() < p).map(([id]) => det(id, 0.4 + 0.5 * r()));
    if (r() < 0.05) playing.push(det("trumpet", 0.35));
    out.push(frame(i * HOP, playing, r() < 0.06 ? "room-noise" : "music"));
  }
  return out;
}

describe("steady hearing", () => {
  it("keeps five parts that drop in and out of single views on screen together", () => {
    const steady = createSteadyHearing();
    const raw = flickeringMinute(7);
    const shown = raw.map((f) => steady.update(f));
    const lastHalf = shown.slice(Math.round(shown.length / 2));
    for (const f of lastHalf) expect(f.playing.map((d) => d.id).sort()).toEqual(["acoustic-piano", "backing-vocals", "choir", "kit", "lead-vocal"]);
  });

  it("changes what is on screen far less often than the raw views do", () => {
    for (const seed of [1, 2, 3]) {
      const steady = createSteadyHearing();
      const raw = flickeringMinute(seed);
      const shown = raw.map((f) => steady.update(f));
      const before = changes(raw);
      const after = changes(shown);
      // The raw list changes nearly every view. Held steady, it changes as the parts arrive, and at
      // most once more in the last half minute (a part that really pulled ahead moving up a place).
      expect(before).toBeGreaterThan(80);
      expect(after).toBeLessThanOrEqual(10);
      expect(changes(shown.slice(Math.round(shown.length / 2)))).toBeLessThanOrEqual(2);
    }
  });

  it("never shows a name heard in one view only", () => {
    const steady = createSteadyHearing();
    const raw = flickeringMinute(11);
    const shown = raw.map((f) => steady.update(f));
    expect(shown.some((f) => f.playing.some((d) => d.id === "trumpet"))).toBe(false);
  });

  it("shows a part within about two seconds of it starting", () => {
    const steady = createSteadyHearing();
    let firstShown: number | null = null;
    for (let i = 0; i < 20; i++) {
      const f = steady.update(frame(i * HOP, [det("acoustic-piano", 0.7)]));
      if (firstShown === null && f.playing.length > 0) firstShown = i * HOP;
    }
    expect(firstShown).not.toBeNull();
    expect(firstShown as number).toBeLessThanOrEqual(2);
  });

  it("lets a part go several seconds after it stops, not at once", () => {
    const steady = createSteadyHearing();
    for (let i = 0; i < 10; i++) steady.update(frame(i * HOP, [det("acoustic-piano", 0.7)]));
    const stoppedAt = 10 * HOP;
    let goneAt: number | null = null;
    for (let i = 10; i < 40; i++) {
      const f = steady.update(frame(i * HOP, []));
      if (goneAt === null && f.playing.length === 0) goneAt = i * HOP;
    }
    expect((goneAt as number) - stoppedAt).toBeGreaterThan(5);
    expect((goneAt as number) - stoppedAt).toBeLessThan(8);
  });

  it("keeps one row when the name deepens or widens for the same part", () => {
    const steady = createSteadyHearing();
    let last: InstrumentFrame | null = null;
    for (let i = 0; i < 20; i++) last = steady.update(frame(i * HOP, [i % 2 === 0 ? det("keys", 0.6, "family") : det("acoustic-piano", 0.6)]));
    expect(last?.playing).toHaveLength(1);
  });

  it("does not say room noise over the list for one quiet view in a rest", () => {
    const steady = createSteadyHearing();
    for (let i = 0; i < 10; i++) steady.update(frame(i * HOP, [det("kit", 0.7)]));
    const f = steady.update(frame(10 * HOP, [], "room-noise"));
    expect(f.heard).toBe("music");
    expect(f.playing.map((d) => d.id)).toEqual(["kit"]);
  });

  it("says room noise once the music has really stopped", () => {
    const steady = createSteadyHearing();
    for (let i = 0; i < 10; i++) steady.update(frame(i * HOP, [det("kit", 0.7)]));
    let f: InstrumentFrame | null = null;
    for (let i = 10; i < 40; i++) f = steady.update(frame(i * HOP, [], "room-noise"));
    expect(f?.heard).toBe("room-noise");
    expect(f?.playing).toEqual([]);
  });

  it("keeps the order unless a part is clearly ahead of the one above it", () => {
    const steady = createSteadyHearing();
    let f: InstrumentFrame | null = null;
    // Two parts trading the lead by a hair every view.
    for (let i = 0; i < 40; i++) f = steady.update(frame(i * HOP, [det("kit", i % 2 ? 0.62 : 0.58), det("acoustic-piano", i % 2 ? 0.58 : 0.62)]));
    const order = f?.playing.map((d) => d.id).join(",");
    let swaps = 0;
    for (let i = 40; i < 80; i++) {
      f = steady.update(frame(i * HOP, [det("kit", i % 2 ? 0.62 : 0.58), det("acoustic-piano", i % 2 ? 0.58 : 0.62)]));
      if (f.playing.map((d) => d.id).join(",") !== order) swaps++;
    }
    expect(swaps).toBe(0);
    // A part that is clearly louder does move up.
    for (let i = 80; i < 110; i++) f = steady.update(frame(i * HOP, [det("kit", 0.2), det("acoustic-piano", 0.9)]));
    expect(f?.playing[0]?.id).toBe("acoustic-piano");
  });

  it("shows the confidence averaged over seconds, not one view", () => {
    const steady = createSteadyHearing();
    let f: InstrumentFrame | null = null;
    for (let i = 0; i < 40; i++) f = steady.update(frame(i * HOP, [det("kit", i % 2 ? 0.9 : 0.5)]));
    const c = f?.playing[0]?.confidence as number;
    expect(c).toBeGreaterThan(0.6);
    expect(c).toBeLessThan(0.8);
  });

  it("passes an unknown frame through and starts over after reset", () => {
    const steady = createSteadyHearing();
    const unknown: InstrumentFrame = { timeSeconds: 0, playing: [], unsure: [], unknown: true };
    expect(steady.update(unknown)).toBe(unknown);
    for (let i = 0; i < 10; i++) steady.update(frame(i * HOP, [det("kit", 0.7)]));
    steady.reset();
    expect(steady.update(frame(20, [det("kit", 0.7)])).playing).toEqual([]);
  });
});
