import { describe, expect, it } from "vitest";
import { sti, testing } from "@eti/dsp";
import { createAmbientFloor } from "./ambient-floor";
import { clarityAdvice, clarityWord, createClarityTracker, octaveEchoes, type ClarityReading } from "./clarity";
import { createAnalysisPipeline } from "./pipeline";
import type { RoomSummary } from "./room";

const SR = 24000;
const room = (rt: number, byOctave = true): RoomSummary => ({
  rt60Seconds: rt,
  ...(byOctave ? { rt60ByOctave: [125, 250, 500, 1000, 2000, 4000].map((centreHz) => ({ centreHz, rt60Seconds: rt })) } : {}),
  bassBuildUp: null, ringRisks: [], bassBalanceDb: 0, brightnessDb: 0, reliable: true, passesHeard: 3, centres: [], levelsDb: [],
});

/**
 * A talker in a steady noise. Phrases of 1.2 s carry a 4 Hz syllable rhythm and are followed by a
 * 0.3 s gap, so the pause is shorter than a second and a one-second meter never reaches it. Speech
 * and noise are both pink, so every octave has the same ratio and the true index is known.
 */
function talker(seconds: number, snrDb: number, seed = 1): Float32Array {
  const speechNoise = testing.pinkNoise({ sampleRate: SR, durationSeconds: seconds, rms: 1, seed });
  const bed = testing.pinkNoise({ sampleRate: SR, durationSeconds: seconds, rms: 1, seed: seed + 1 });
  const speechRms = 0.1;
  const noiseRms = speechRms * Math.pow(10, -snrDb / 20);
  const out = new Float32Array(speechNoise.length);
  for (let i = 0; i < out.length; i++) {
    const t = i / SR;
    const inPhrase = t % 1.5 < 1.2;
    // Mean square of the envelope is one over a phrase, so the speech level is exactly speechRms.
    const env = inPhrase ? (1 + 0.5 * Math.cos(2 * Math.PI * 4 * t)) / Math.sqrt(1.125) : 0;
    out[i] = (speechNoise[i] as number) * speechRms * env + (bed[i] as number) * noiseRms;
  }
  return out;
}

interface Heard {
  reading: ClarityReading | null;
  /** What the previous estimate would have said: one-second samples of the slow level, 10th and 80th percentile. */
  legacySnr: number;
}

function listen(signal: Float32Array, rt: number, over: { speaking?: boolean; room?: RoomSummary | null; sharedFloor?: boolean } = {}): Heard {
  const pipe = createAnalysisPipeline({ sampleRate: SR });
  // With a shared floor the owner (the program gate in the app) feeds it, and the tracker only reads it.
  const floor = over.sharedFloor ? createAmbientFloor() : undefined;
  const tracker = createClarityTracker(floor);
  let reading: ClarityReading | null = null;
  const seconds: number[] = [];
  const block = SR / 10;
  for (let at = 0, n = 0; at + block <= signal.length; at += block, n++) {
    pipe.push(signal.subarray(at, at + block));
    const f = pipe.frame();
    floor?.push(f.leqFramesDbfs, false);
    if (n % 10 === 9) seconds.push(f.level.aSlowDbfs);
    reading = tracker.update({
      timeSeconds: f.timeSeconds,
      leqFramesDbfs: f.leqFramesDbfs,
      bandCentres: f.speechBands.centres,
      bandLevelsDb: f.speechBands.levelsDb,
      speaking: over.speaking ?? true,
      excluded: false,
      room: over.room === undefined ? room(rt) : over.room,
      bandPlaying: false,
    });
  }
  const recent = seconds.slice(-30).sort((a, b) => a - b);
  const noise = recent[Math.floor(recent.length * 0.1)] as number;
  const speech = recent[Math.min(recent.length - 1, Math.floor(recent.length * 0.8))] as number;
  return { reading, legacySnr: speech - noise };
}

describe("clarity", () => {
  it("reads the same from the floor the program gate keeps as from its own", { timeout: 60000 }, () => {
    const own = listen(talker(60, 15), 1.0);
    const shared = listen(talker(60, 15), 1.0, { sharedFloor: true });
    expect(shared.reading).not.toBeNull();
    expect(shared.reading?.sti).toBe(own.reading?.sti);
    expect(shared.reading?.snrDb).toBe(own.reading?.snrDb);
  });

  it("is within 0.05 of the index worked out from the true values, with 0.3 s pauses at 4 Hz syllables", { timeout: 60000 }, () => {
    const heard = listen(talker(60, 15), 1.0);
    const truth = sti({ rt60Seconds: new Array<number>(7).fill(1.0), snrDb: 15 });
    expect(heard.reading).not.toBeNull();
    expect(Math.abs((heard.reading?.sti ?? 0) - truth)).toBeLessThan(0.05);
    expect(Math.abs((heard.reading?.snrDb ?? 0) - 15)).toBeLessThan(2);
    // The old estimate, from one-second samples, cannot see a 0.3 s pause: it reads a far smaller ratio and a far lower index.
    const legacy = sti({ rt60Seconds: new Array<number>(7).fill(1.0), snrDb: heard.legacySnr });
    expect(Math.abs(legacy - truth), `legacy ratio ${heard.legacySnr.toFixed(1)} dB gives ${legacy.toFixed(2)}, truth ${truth.toFixed(2)}`).toBeGreaterThan(0.05);
  });

  it("follows a worse ratio down, and an echoing room down", { timeout: 60000 }, () => {
    const clean = listen(talker(60, 25), 0.5).reading;
    const noisy = listen(talker(60, 6), 0.5).reading;
    const echoing = listen(talker(60, 25), 3.5).reading;
    expect(clean?.word).toBe("Clear");
    expect((noisy?.sti ?? 1)).toBeLessThan(clean?.sti ?? 0);
    expect(echoing?.word).not.toBe("Clear");
    expect(echoing?.cause).toBe("echo");
  });

  it("gives words by index", () => {
    expect(clarityWord(0.7)).toBe("Clear");
    expect(clarityWord(0.5)).toBe("Mostly clear");
    expect(clarityWord(0.3)).toBe("Hard to follow");
  });

  it("says nothing without a room check, outside speaking, or before enough speech is heard", { timeout: 60000 }, () => {
    const sig = talker(40, 20);
    expect(listen(sig, 1, { room: null }).reading).toBeNull();
    expect(listen(sig, 1, { speaking: false }).reading).toBeNull();
    expect(listen(talker(5, 20), 1).reading).toBeNull();
  });

  it("uses the speech-range echo for rooms saved before the octave figures existed", () => {
    expect(octaveEchoes(room(1.4, false))).toEqual(new Array<number>(7).fill(1.4));
    expect(clarityAdvice("none", "Main")).toBeNull();
    expect(clarityAdvice("echo", "House")).toContain("house");
  });
});
