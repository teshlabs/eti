import { describe, expect, it } from "vitest";
import { soundcheckWav } from "./soundcheck-file";

describe("soundcheck file", () => {
  it("is a mono 16-bit WAV about 46 seconds long, with the sweep in it", () => {
    const { bytes, seconds } = soundcheckWav(16000);
    const view = new DataView(bytes.buffer);
    expect(String.fromCharCode(...bytes.slice(0, 4))).toBe("RIFF");
    expect(view.getUint32(24, true)).toBe(16000);
    expect(view.getUint16(22, true)).toBe(1);
    expect(seconds).toBeCloseTo(0.5 + 3 * 14, 1);
    expect(bytes.length).toBe(44 + Math.round(seconds * 16000) * 2);
    // The sweep is loud enough to be worth playing: not silence.
    let peak = 0;
    for (let i = 44; i < bytes.length; i += 2) peak = Math.max(peak, Math.abs(view.getInt16(i, true)));
    expect(peak).toBeGreaterThan(10000);
  });
});
