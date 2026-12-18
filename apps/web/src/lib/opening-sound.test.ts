import { describe, expect, it } from "vitest";
import { OPENING_ACCENT_SECONDS, OPENING_SECONDS, openingSamples, openingSoundOn, setOpeningSound } from "./opening-sound";

// The rate the app renders at.
const RATE = 22050;

// Level of one frequency over a stretch (Goertzel), as amplitude.
function amp(x: Float32Array, freq: number, from: number, to: number): number {
  const c = 2 * Math.cos((2 * Math.PI * freq) / RATE);
  let s1 = 0;
  let s2 = 0;
  for (let i = from; i < to; i++) {
    const s0 = (x[i] ?? 0) + c * s1 - s2;
    s2 = s1;
    s1 = s0;
  }
  return (2 * Math.sqrt(Math.max(s1 * s1 + s2 * s2 - c * s1 * s2, 0))) / (to - from);
}
const db = (a: number): number => 20 * Math.log10(a + 1e-12);
function rms(x: Float32Array, from: number, to: number): number {
  let sum = 0;
  for (let i = from; i < to; i++) sum += (x[i] ?? 0) ** 2;
  return Math.sqrt(sum / (to - from));
}

describe("the opening sound", () => {
  const x = openingSamples(RATE);

  it(`lasts ${OPENING_SECONDS} s, peaks at -12 dBFS and ends in silence`, () => {
    expect(x.length).toBe(Math.round(OPENING_SECONDS * RATE));
    let peak = 0;
    for (const s of x) peak = Math.max(peak, Math.abs(s));
    expect(db(peak)).toBeCloseTo(-12, 2);
    expect(Math.abs(x[x.length - 1] ?? 1)).toBeLessThan(1e-4);
  });

  it("is the same on every phone", () => {
    expect(Array.from(openingSamples(RATE).subarray(0, 2000))).toEqual(Array.from(x.subarray(0, 2000)));
  });

  it("lands its second, fuller stroke on the accent time", () => {
    const at = Math.round(OPENING_ACCENT_SECONDS * RATE);
    const before = rms(x, at - Math.round(0.05 * RATE), at);
    const after = rms(x, at, at + Math.round(0.05 * RATE));
    expect(db(after) - db(before)).toBeGreaterThan(6);
  });

  it("rings the chord D, A, E and F# well above notes outside it", () => {
    const from = Math.round((OPENING_ACCENT_SECONDS + 0.1) * RATE);
    const to = from + Math.round(0.5 * RATE);
    const off = Math.max(amp(x, 330, from, to), amp(x, 523.25, from, to), amp(x, 830.6, from, to));
    for (const f of [293.66, 440, 659.25, 739.99]) expect(db(amp(x, f, from, to)) - db(off)).toBeGreaterThan(15);
  });

  it("puts almost nothing below 250 Hz, where a phone speaker only rattles", () => {
    const low = Math.max(...[60, 100, 150, 200].map((f) => amp(x, f, 0, x.length)));
    expect(db(amp(x, 293.66, 0, x.length)) - db(low)).toBeGreaterThan(25);
  });

  it("is on by default and remembers being turned off", () => {
    const store = new Map<string, string>();
    const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) };
    expect(openingSoundOn(storage)).toBe(true);
    setOpeningSound(storage, false);
    expect(openingSoundOn(storage)).toBe(false);
  });
});
