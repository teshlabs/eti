import { describe, expect, it } from "vitest";
import { classIndex } from "./classes";
import { ACTIVITY_FRAMES, createActivityGate, gateFrame } from "./activity";
import type { InstrumentFrame } from "./instruments";

const frame = (classes: Record<string, number>): Float32Array => {
  const s = new Float32Array(521);
  for (const [name, v] of Object.entries(classes)) s[classIndex(name)] = v;
  return s;
};

const run = (frames: Float32Array[]) => {
  const gate = createActivityGate();
  return frames.map((f) => gate.next(f));
};

describe("the room gate", () => {
  it("calls digital silence silence and room tone room noise", () => {
    expect(run(Array(8).fill(frame({ Silence: 1 }))).at(-1)?.activity).toBe("silence");
    expect(run(Array(8).fill(frame({ Rustle: 0.4, Silence: 0.1 }))).at(-1)?.activity).toBe("room-noise");
  });
  it("calls a generator room noise, never music", () => {
    const readings = run(Array(20).fill(frame({ Engine: 0.6, Vehicle: 0.3, Music: 0.02 })));
    expect(readings.every((r) => r.activity === "room-noise")).toBe(true);
  });
  it("is not fooled by one odd frame: a single Music spike in noise stays room noise", () => {
    const noise = frame({ Vehicle: 0.6, Music: 0.01 });
    const readings = run([noise, noise, noise, noise, frame({ Music: 0.64 }), noise, noise, noise]);
    expect(readings.every((r) => r.activity === "room-noise")).toBe(true);
  });
  it("hears music within about a second, and keeps it through a quiet bar", () => {
    const quiet = frame({ Silence: 0.2 });
    const music = frame({ Music: 0.9 });
    const readings = run([quiet, quiet, music, music, music, music, frame({ Music: 0.25 }), frame({ Music: 0.2 })]);
    expect(readings[3]?.activity).toBe("music");
    // The average falls through 0.3 but stays above the lower bar, so the band does not drop out.
    expect(readings.at(-1)?.activity).toBe("music");
  });
  it("lets go of music after about two seconds without it", () => {
    const readings = run([...Array(6).fill(frame({ Music: 0.95 })), ...Array(ACTIVITY_FRAMES + 1).fill(frame({ Silence: 1 }))]);
    expect(readings.at(-1)?.activity).toBe("silence");
  });
  it("tells speech from music, and music wins when both are there", () => {
    expect(run(Array(6).fill(frame({ Speech: 0.95 }))).at(-1)?.activity).toBe("speech");
    expect(run(Array(6).fill(frame({ Speech: 0.9, Music: 0.8 }))).at(-1)?.activity).toBe("music");
  });
  it("hears a solo instrument whose Music score is low through its own class", () => {
    expect(run(Array(6).fill(frame({ Trumpet: 0.75, Music: 0.2 }))).at(-1)?.activity).toBe("music");
  });
  it("does not call a cough speech", () => {
    const cough = frame({ Cough: 1, Speech: 0.36 });
    const still = frame({ Silence: 0.5 });
    expect(run([still, cough, still, still, cough, still]).every((r) => r.activity !== "speech")).toBe(true);
  });
});

describe("gateFrame", () => {
  const heard: InstrumentFrame = {
    timeSeconds: 3,
    playing: [
      { id: "keys", depth: "family", confidence: 0.99, levelDb: null, calibrated: true },
      { id: "speech", depth: "instrument", confidence: 0.9, levelDb: null, calibrated: true },
    ],
    unsure: ["keys", "voices"],
    unknown: false,
  };
  it("empties the frame in room noise and silence, and says which", () => {
    expect(gateFrame(heard, { activity: "room-noise", music: 0, speech: 0 })).toMatchObject({ playing: [], unsure: [], heard: "room-noise" });
    expect(gateFrame(heard, { activity: "silence", music: 0, speech: 0 })).toMatchObject({ playing: [], unsure: [], heard: "silence" });
  });
  it("keeps only voices over speech", () => {
    const g = gateFrame(heard, { activity: "speech", music: 0, speech: 1 });
    expect(g.playing.map((d) => d.id)).toEqual(["speech"]);
    expect(g.unsure).toEqual(["voices"]);
  });
  it("keeps everything with music", () => {
    expect(gateFrame(heard, { activity: "music", music: 1, speech: 0 }).playing).toHaveLength(2);
  });
});
