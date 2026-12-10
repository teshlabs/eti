import { describe, expect, it } from "vitest";
import { createAnalysisPipeline } from "@eti/engine";
import { createNativeDsp, decodePcm16, describeNative, encodePcm16 } from "./native-pcm";

const SR = 48000;

function sine(freq: number, seconds: number, amp = 0.5): Float32Array {
  const out = new Float32Array(Math.round(SR * seconds));
  for (let i = 0; i < out.length; i++) out[i] = amp * Math.sin((2 * Math.PI * freq * i) / SR);
  return out;
}

describe("decodePcm16", () => {
  it("reads known sample values, including negatives", () => {
    // 0, 16384, -16384, -32768 as little-endian bytes.
    const bytes = Uint8Array.from([0x00, 0x00, 0x00, 0x40, 0x00, 0xc0, 0x00, 0x80]);
    const out = decodePcm16(btoa(String.fromCharCode(...bytes)));
    expect(Array.from(out)).toEqual([0, 0.5, -0.5, -1]);
  });

  it("drops a half sample instead of inventing one", () => {
    expect(decodePcm16(btoa("\u0000@\u0001")).length).toBe(1);
  });

  it("round trips a tone to within one 16-bit step", () => {
    const tone = sine(1000, 0.05);
    const back = decodePcm16(encodePcm16(tone));
    expect(back.length).toBe(tone.length);
    for (let i = 0; i < tone.length; i++) expect(Math.abs((back[i] as number) - (tone[i] as number))).toBeLessThan(1 / 16000);
  });
});

describe("createNativeDsp", () => {
  it("emits one frame for every tenth of a second of audio, however the chunks are cut", () => {
    let frames = 0;
    const dsp = createNativeDsp(SR, () => frames++);
    const tone = sine(440, 1);
    // Awkward chunk sizes on purpose: the native side does not promise a round number.
    for (let at = 0; at < tone.length; at += 1000) dsp.push(tone.subarray(at, Math.min(at + 1000, tone.length)));
    expect(frames).toBe(10);
  });

  it("measures a known tone the same way the browser path does", () => {
    const direct = createAnalysisPipeline({ sampleRate: SR });
    let viaNative: ReturnType<typeof direct.frame> | null = null;
    const dsp = createNativeDsp(SR, (f) => (viaNative = f));
    const tone = sine(1000, 2, 0.25);
    direct.push(tone);
    for (let at = 0; at < tone.length; at += 4800) dsp.push(tone.subarray(at, at + 4800));
    expect(viaNative).not.toBeNull();
    // Chunking changes the order of floating point sums slightly, so compare to a tolerance.
    const want = direct.frame();
    const got = viaNative as unknown as ReturnType<typeof direct.frame>;
    expect(got.level.aSlowDbfs).toBeCloseTo(want.level.aSlowDbfs, 6);
    expect(got.loudness.momentaryLufs).toBeCloseTo(want.loudness.momentaryLufs, 6);
    expect(got.bands.levelsDb[13]).toBeCloseTo(want.bands.levelsDb[13] as number, 6);
  });

  it("starts counting again after a reset", () => {
    let frames = 0;
    const dsp = createNativeDsp(SR, () => frames++);
    dsp.push(new Float32Array(4000));
    dsp.reset();
    dsp.push(new Float32Array(4000));
    expect(frames).toBe(0);
  });
});

describe("describeNative", () => {
  it("only calls processing off for the unprocessed source", () => {
    expect(describeNative("unprocessed", SR).processingOff).toBe(true);
    expect(describeNative("voice-recognition", SR).processingOff).toBeNull();
    expect(describeNative("mic", SR).autoGainControl).toBe("unknown");
  });

  it("reports the sample rate the phone delivered", () => {
    expect(describeNative("unprocessed", 44100).contextSampleRate).toBe(44100);
  });
});

import { stoppedFromNotification } from "./native-pcm";
describe("stop from the notification", () => {
  it("is told apart from a microphone failure", () => {
    expect(stoppedFromNotification("stop-action")).toBe(true);
    expect(stoppedFromNotification("The microphone stopped delivering sound.")).toBe(false);
  });
});
