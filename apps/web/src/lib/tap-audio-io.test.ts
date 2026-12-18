import { afterEach, describe, expect, it, vi } from "vitest";
import type { LiveCapture } from "./capture";
import type { Playing, Speaker } from "./speaker";
import { audioIoFor, createTapAudioIo } from "./tap-audio-io";

/** A native-style capture whose tap sends the given blocks, then nothing. */
function tapCapture(blocks: Float32Array[]): LiveCapture & { tapped: number; untapped: number } {
  const capture = {
    kind: "native" as const,
    report: {} as LiveCapture["report"],
    sampleRate: 48000,
    context: null,
    source: null,
    tapped: 0,
    untapped: 0,
    onFrame: () => () => {},
    stop() {},
    tap(port: MessagePort) {
      capture.tapped += 1;
      for (const b of blocks) port.postMessage(b);
      return Promise.resolve(() => {
        capture.untapped += 1;
      });
    },
  };
  return capture;
}

function fakeSpeaker(): Speaker & { played: Float32Array[]; closed: number; stopped: number } {
  const speaker = {
    played: [] as Float32Array[],
    closed: 0,
    stopped: 0,
    play(signal: Float32Array): Promise<Playing> {
      speaker.played.push(signal);
      return Promise.resolve({
        ended: Promise.resolve(),
        seconds: () => signal.length / 48000,
        stop() {
          speaker.stopped += 1;
        },
      });
    },
    close() {
      speaker.closed += 1;
    },
  };
  return speaker;
}

afterEach(() => {
  vi.useRealTimers();
});

describe("createTapAudioIo", () => {
  it("plays the signal and returns what the microphone heard, in order", async () => {
    const capture = tapCapture([new Float32Array([0.1, 0.2]), new Float32Array([0.3])]);
    const speaker = fakeSpeaker();
    const io = createTapAudioIo(capture, speaker);
    const sweep = new Float32Array(480);
    const recorded = await io.playAndRecord(sweep, 0.05, () => {});
    expect(Array.from(recorded)).toEqual([0.1, 0.2, 0.3].map((v) => Math.fround(v)));
    expect(speaker.played).toEqual([sweep]);
    expect(io.sampleRate).toBe(48000);
  });

  it("lets go of the microphone tap and the speaker once done", async () => {
    const capture = tapCapture([new Float32Array([0.5])]);
    const speaker = fakeSpeaker();
    await createTapAudioIo(capture, speaker).playAndRecord(new Float32Array(10), 0.01, () => {});
    expect(capture.untapped).toBe(capture.tapped);
    expect(speaker.stopped).toBe(1);
    expect(speaker.closed).toBe(1);
  });

  it("still lets go of the tap and the speaker when playback fails", async () => {
    const capture = tapCapture([]);
    const speaker = fakeSpeaker();
    speaker.play = () => Promise.reject(new Error("no output"));
    await expect(createTapAudioIo(capture, speaker).playAndRecord(new Float32Array(10), 0, () => {})).rejects.toThrow("no output");
    expect(capture.untapped).toBe(1);
    expect(speaker.closed).toBe(1);
  });

  it("listens until the room is judged loud enough, timed by its own clock", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout"] });
    const capture = tapCapture([new Float32Array(100)]);
    let now = 0;
    const io = createTapAudioIo(capture, fakeSpeaker(), () => now);
    const seen: number[] = [];
    const listening = io.listenUntil((heard) => heard.length >= 100 && now >= 4, 60, (s) => seen.push(s));
    for (let i = 0; i < 3; i++) {
      // Lets the port deliver its messages, which travel outside the faked timers.
      await new Promise((resolve) => setImmediate(resolve));
      now += 2;
      await vi.advanceTimersByTimeAsync(2000);
    }
    const heard = await listening;
    expect(heard.length).toBe(100);
    expect(seen).toEqual([2, 4]);
    expect(capture.untapped).toBe(1);
  });

  it("stops at the time limit even when it never hears enough", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout"] });
    let now = 0;
    const io = createTapAudioIo(tapCapture([]), fakeSpeaker(), () => now);
    const seen: number[] = [];
    const listening = io.listenUntil(() => false, 6, (s) => seen.push(s));
    for (let i = 0; i < 3; i++) {
      await new Promise((resolve) => setImmediate(resolve));
      now += 2;
      await vi.advanceTimersByTimeAsync(2000);
    }
    await listening;
    expect(seen).toEqual([2, 4, 6]);
  });
});

describe("audioIoFor", () => {
  it("uses the tap and a speaker of its own for the Android capture, which has no audio graph", () => {
    const make = vi.fn(fakeSpeaker);
    const io = audioIoFor(tapCapture([]), make);
    expect(make).toHaveBeenCalledTimes(1);
    expect(io.sampleRate).toBe(48000);
  });
});
