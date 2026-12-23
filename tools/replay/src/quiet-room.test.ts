import { testing } from "@eti/dsp";
import type { InstrumentState } from "@eti/engine";
import { describe, expect, it } from "vitest";
import { runChain } from "./chain";

/**
 * Daniel tested the live app in a silent room at 5 am: no fan, no traffic. The headline said "Waiting
 * for the music" but the app still gave fix cards for the mic's own noise and for his hands on the
 * phone. These replays are that room, five minutes of it, through the whole engine path.
 */

const SR = 24000;
const SECONDS = 300;

const dbToAmp = (db: number): number => Math.pow(10, db / 20);

/** Brown noise (power falling 6 dB an octave, the shape of mic self-noise and room rumble) scaled to an exact RMS. */
function brownNoise(seconds: number, rmsDb: number, seed: number): Float32Array {
  const rng = testing.createRng(seed);
  const out = new Float32Array(Math.round(seconds * SR));
  let y = 0;
  let energy = 0;
  for (let i = 0; i < out.length; i++) {
    // A leaky integral keeps it from wandering off: a corner at about 2 Hz.
    y = y * 0.9995 + testing.gaussian(rng);
    out[i] = y;
    energy += y * y;
  }
  const scale = dbToAmp(rmsDb) / Math.sqrt(energy / out.length);
  for (let i = 0; i < out.length; i++) out[i] = (out[i] ?? 0) * scale;
  return out;
}

/** The quiet room as the phone hears it: brown noise at -65 dBFS, 50 Hz mains hum at -70, a DC offset and three knocks of the hand. */
function quietRoom(): Float32Array {
  const room = brownNoise(SECONDS, -65, 11);
  const hum = testing.sine({ sampleRate: SR, durationSeconds: SECONDS, frequency: 50, amplitude: dbToAmp(-70) * Math.SQRT2 });
  for (let i = 0; i < room.length; i++) room[i] = (room[i] ?? 0) + (hum[i] ?? 0) + 0.004;
  // A hand on the phone: a slow swing under 20 Hz and a thud near 60 Hz that dies in a fifth of a second.
  for (const at of [70, 150, 230]) {
    for (let i = 0; i < SR * 0.6; i++) {
      const k = Math.round(at * SR) + i;
      const swing = 0.03 * Math.exp(-i / (SR * 0.2)) * Math.sin((2 * Math.PI * 9 * i) / SR);
      const thud = 0.012 * Math.exp(-i / (SR * 0.05)) * Math.sin((2 * Math.PI * 60 * i) / SR);
      room[k] = (room[k] ?? 0) + swing + thud;
    }
  }
  return room;
}

const NOTHING: InstrumentState[] = [{ id: "speech", score: 0.01, present: false }, { id: "singing", score: 0.01, present: false }, { id: "keys", score: 0.02, present: false }, { id: "kit", score: 0.01, present: false }];
const quietScript = {
  moment: () => ({ moment: "silence-crowd" as const, confirmed: true }),
  instruments: () => NOTHING,
};

describe("a silent room, five minutes", () => {
  const signal = quietRoom();

  it("is a real trap: judged as music, the same room gets fix cards", () => {
    const old = runChain({ signal, ...quietScript, gated: false });
    // The cards the volunteer would have been given: the sub reads heavy because mic self-noise falls 6 dB an octave, and a 50 Hz hum reads as a buzz.
    expect(old.cards.map((c) => c.problemId)).toContain("low-end-too-heavy");
    expect(old.cards.length).toBeGreaterThan(0);
  }, 120_000);

  it("gives no card at all, and no verdict on the music", () => {
    const run = runChain({ signal, ...quietScript });
    expect(run.cards).toEqual([]);
    expect(run.final.cards).toEqual([]);
    expect(run.final.noKnob).toEqual([]);
    expect(run.seconds.every((s) => s.verdictMetrics.length === 0)).toBe(true);
    // The gate never opened, after its first ten seconds of finding out how quiet the room is.
    expect(run.seconds.some((s) => s.gate.programPresent)).toBe(false);
  }, 120_000);

  it("still shows what the mic hears: the level and the spectrum are measured the whole time", () => {
    const run = runChain({ signal, ...quietScript });
    const settled = run.seconds.filter((s) => s.t > 10);
    expect(settled.every((s) => Number.isFinite(s.aSlowDbfs) && s.aSlowDbfs < -60 && s.aSlowDbfs > -95)).toBe(true);
    expect(settled.every((s) => s.bandsFinite)).toBe(true);
  }, 120_000);

  it("a room that is only handled, with no voice and no kit, asks for the phone to be held still and still gives no card", () => {
    const run = runChain({ signal, ...quietScript });
    expect(run.seconds.some((s) => s.handling)).toBe(true);
    expect(run.cards).toEqual([]);
  }, 120_000);

  it("a ring in the same room still gives the feedback card, and nothing else", () => {
    const ringing = Float32Array.from(signal);
    // A 2.5 kHz tone from the noise floor, up 20 dB a second, from two minutes in.
    const ring = testing.feedbackTone({ sampleRate: SR, durationSeconds: 5, frequency: 2500, growthDbPerSecond: 20, startAmplitude: 0.0006, ceilingAmplitude: 0.4 });
    const at = 120 * SR;
    for (let i = 0; i < ring.length; i++) ringing[at + i] = (ringing[at + i] ?? 0) + (ring[i] ?? 0);
    const run = runChain({ signal: ringing, ...quietScript });
    const feedback = run.cards.filter((c) => c.family === "feedback");
    expect(feedback.length).toBeGreaterThan(0);
    expect(feedback[0]?.t).toBeGreaterThan(120);
    expect(feedback[0]?.t).toBeLessThan(130);
    // Whatever else happens, only the ring is acted on.
    expect(run.cards.filter((c) => c.family !== "feedback")).toEqual([]);
  }, 120_000);
});
