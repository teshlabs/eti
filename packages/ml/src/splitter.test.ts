import { describe, expect, it } from "vitest";
import { PLAYING_FLOOR_DB, SPLITTER_BINS, readingFrom, roomDb, splitterFrames, splitterPower } from "./splitter";

// The same signal built in numpy (training's own framing): a 1 kHz tone at 0.5 and a 3.1 kHz tone at
// 0.125, 4096 samples at 16 kHz. Reference powers from np.fft.rfft with np.hanning(1025)[:-1].
const REF = { frames: 13, bin64: 16384.0, bin198: 831.2550843, total: 26112.0001 };

function signal(): Float32Array {
  const x = new Float32Array(4096);
  for (let i = 0; i < x.length; i++) x[i] = 0.5 * Math.sin((2 * Math.PI * 1000 * i) / 16000) + 0.125 * Math.sin((2 * Math.PI * 3100 * i) / 16000);
  return x;
}

describe("the splitter's front end", () => {
  it("frames the audio as training did", () => {
    expect(splitterFrames(4096)).toBe(REF.frames);
    expect(splitterFrames(1023)).toBe(0);
    expect(splitterFrames(16000 * 5)).toBe(309);
  });

  it("gives the same power spectrum as numpy, bin by bin", () => {
    const { power, frames } = splitterPower(signal());
    expect(frames).toBe(REF.frames);
    expect(power.length).toBe(SPLITTER_BINS * frames);
    for (let f = 0; f < frames; f++) {
      expect(power[64 * frames + f]).toBeCloseTo(REF.bin64, 0);
      expect((power[198 * frames + f] as number) / REF.bin198).toBeCloseTo(1, 4);
      let total = 0;
      for (let k = 0; k < SPLITTER_BINS; k++) total += power[k * frames + f] as number;
      expect(total / REF.total).toBeCloseTo(1, 4);
    }
  });
});

describe("a splitter reading", () => {
  it("names the model's outputs and adds the parts and the rest into the room's level", () => {
    const r = readingFrom(new Float32Array([70, 70, 60, 70, 60, 40, 50]), new Float32Array([0.1, 0.7, 0.1, 0.05, 0.05]), new Float32Array([0, 0.9, 0.1, 0]));
    expect(r.levelsDb.keys).toBe(70);
    expect(r.restDb).toBe(50);
    expect(r.moment.praise).toBeCloseTo(0.7);
    expect(r.voices.one).toBeCloseTo(0.9);
    const room = 10 * Math.log10(3 * 1e7 + 2 * 1e6 + 1e4 + 1e5);
    expect(roomDb(r)).toBeCloseTo(room, 6);
    expect(r.levelsDb.other - roomDb(r)).toBeLessThan(PLAYING_FLOOR_DB);
  });
});
