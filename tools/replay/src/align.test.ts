import { testing } from "@eti/dsp";
import { describe, expect, it } from "vitest";
import { HOP_SECONDS, align, bestLag, deskActivity, deskTime, hopEnergies, onsets, onsetsFromEnergy, sumEnergies, type DeskChannel } from "./align";

const { createRng, gaussian, inRoom } = testing;
const RATE = 4000;

/** Phrases of a sung-like tone between `from` and `to` seconds, with random lengths and gaps. */
function phrases(seconds: number, from: number, to: number, seed: number): Float32Array {
  const rng = createRng(seed);
  const out = new Float32Array(seconds * RATE);
  let t = from;
  while (t < to) {
    const length = 0.4 + rng() * 1.6;
    const pitch = 200 + rng() * 300;
    for (let i = Math.round(t * RATE); i < Math.min(out.length, Math.round(Math.min(to, t + length) * RATE)); i++) {
      out[i] = 0.3 * Math.sin((2 * Math.PI * pitch * i) / RATE);
    }
    t += length + 0.1 + rng() * 0.6;
  }
  return out;
}

/** Drum hits about twice a second, with jitter, between `from` and `to`. */
function hits(seconds: number, from: number, to: number, seed: number): Float32Array {
  const rng = createRng(seed);
  const out = new Float32Array(seconds * RATE);
  for (let t = from; t < to; t += 0.35 + rng() * 0.3) {
    const start = Math.round(t * RATE);
    for (let i = 0; i < 0.15 * RATE && start + i < out.length; i++) out[start + i] = 0.6 * gaussian(rng) * Math.exp(-i / (0.03 * RATE));
  }
  return out;
}

/**
 * What the phone hears: the desk channels mixed, in a reverberant room, at a lower level, with
 * room noise, on a clock that runs `ppm` fast and started `offset` seconds before the desk.
 */
function phoneOf(channels: readonly Float32Array[], seconds: number, offset: number, ppm: number, seed: number): Float32Array {
  const mix = new Float32Array(channels[0]!.length);
  for (const c of channels) for (let i = 0; i < mix.length; i++) mix[i] = (mix[i] as number) + (c[i] as number);
  const room = inRoom(mix, RATE, 1.2, seed);
  const rng = createRng(seed + 1);
  const out = new Float32Array(seconds * RATE);
  for (let n = 0; n < out.length; n++) {
    const d = ((n / RATE - offset) / (1 + ppm / 1e6)) * RATE;
    const i = Math.floor(d);
    const f = d - i;
    const v = i >= 0 && i + 1 < room.length ? (room[i] as number) * (1 - f) + (room[i + 1] as number) * f : 0;
    out[n] = 0.2 * v + 0.003 * gaussian(rng);
  }
  return out;
}

describe("onsets", () => {
  it("rises at a step in level and ignores the fall", () => {
    const x = new Float32Array(RATE);
    x.fill(0.5, RATE / 4, RATE / 2);
    const o = onsets(x, RATE);
    const step = Math.round(0.25 / HOP_SECONDS);
    expect(o[step]).toBeGreaterThan(50);
    expect(Math.max(...o.slice(step + 1))).toBe(0);
  });
});

describe("bestLag", () => {
  it("finds a known shift of a random pulse train, either way", () => {
    const rng = createRng(4);
    const desk = Float64Array.from({ length: 3000 }, () => (rng() < 0.05 ? 1 + rng() : 0));
    for (const shift of [-137, 0, 412]) {
      const phone = new Float64Array(3600);
      for (let i = 0; i < desk.length; i++) if (i + shift + 300 >= 0 && i + shift + 300 < phone.length) phone[i + shift + 300] = desk[i] as number;
      const found = bestLag(phone, desk, -1000, 1000);
      expect(found.lag).toBeCloseTo(shift + 300, 0);
      expect(found.clarity).toBeGreaterThan(2);
    }
  });
});

describe("align and deskActivity on a synthetic service", () => {
  const SECONDS = 360;
  const singing = phrases(SECONDS, 0, 120, 1);
  for (const [i, v] of phrases(SECONDS, 210, 300, 2).entries()) if (v) singing[i] = v;
  const kit = hits(SECONDS, 60, 180, 3);
  // A talk microphone that is open the whole time and not mapped to an instrument.
  const talk = phrases(SECONDS, 0, SECONDS, 5).map((v) => v * 0.2);
  const desk: DeskChannel[] = [
    { instrument: "singing", energy: hopEnergies(singing, RATE) },
    { instrument: "kit", energy: hopEnergies(kit, RATE) },
    { instrument: null, energy: hopEnergies(talk, RATE) },
  ];
  const offset = 7.3;
  const ppm = 150;
  const phone = phoneOf([singing, kit, talk], SECONDS + 10, offset, ppm, 9);
  const alignment = align(onsets(phone, RATE), onsetsFromEnergy(sumEnergies(desk.map((c) => c.energy))), { windowSeconds: 60 });

  it("finds the offset to within 10 ms and the clock drift to within 30 ppm", () => {
    expect(Math.abs(alignment.offsetSeconds - offset)).toBeLessThan(0.01);
    expect(Math.abs(alignment.driftPpm - ppm)).toBeLessThan(30);
    expect(alignment.clarity).toBeGreaterThan(1.5);
    // At the far end the drift is worth 54 ms; the mapping keeps it within 10 ms.
    expect(Math.abs(deskTime(offset + 360 * (1 + ppm / 1e6), alignment) - 360)).toBeLessThan(0.01);
  });

  it("says which mapped channels were playing in each 30-second stretch of the phone recording", () => {
    const stretches = deskActivity(desk, phone.length / RATE, alignment);
    const at = (phoneSeconds: number) => stretches.find((s) => s.start <= phoneSeconds && phoneSeconds < s.end)!;
    // Phone time = desk time + 7.3 s, so pick stretch centres well inside each part.
    expect(at(30 + 15).instruments).toEqual(["singing"]);
    expect(at(90 + 15).instruments).toEqual(["kit", "singing"]);
    expect(at(150 + 15).instruments).toEqual(["kit"]);
    expect(at(240 + 15).instruments).toEqual(["singing"]);
    // Only the unmapped talk microphone is open here.
    expect(at(330 + 15).instruments).toEqual([]);
    // The first stretch starts before the desk did.
    expect(stretches[0]!.covered).toBe(false);
    expect(at(150).covered).toBe(true);
  });
});
