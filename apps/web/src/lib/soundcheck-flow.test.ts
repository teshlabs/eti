import { convolveReal, measureRoom, testing, type Sweep } from "@eti/dsp";
import { describe, expect, it } from "vitest";
import { roomFindings } from "@eti/engine";
import { measuredRoom, roomStatus, skippedRoom } from "./room-store";
import { runListening, silenceLevelDbfs, runSelfPlayed, soundcheckSignal, toneFile, type Measure, type SoundcheckIo, type SoundcheckProgress } from "./soundcheck-flow";

// The real flow uses 48 kHz and a ten second sweep. A 16 kHz sample rate keeps the synthetic
// service fast while exercising the same code.
const FS = 16000;

const measure: Measure = (recordings, sweep: Sweep) => Promise.resolve(measureRoom(recordings, sweep));

/** A simulated room and phone: what the microphone records when a signal is played. */
function simulatedIo(options: {
  rt60: number;
  noiseRms?: number;
  delaySeconds?: number;
  leadSilenceSeconds?: number;
  deaf?: boolean;
  /** The playing device's clock against this phone's, in parts per million. Two devices never run at exactly the same rate. */
  driftPpm?: number;
  /** Seconds into the recording at which a hand knocks the phone. */
  knocksAt?: number[];
  /** Sample rate of both devices. The speech test needs at least 24 kHz. */
  sampleRate?: number;
  /** What the desk device plays: the whole tone file, or only the passes, as files saved before the speech test. */
  file?: "tone" | "passes";
  /** Room sound recorded after the file ends, if the phone keeps listening. */
  tailSeconds?: number;
}): SoundcheckIo {
  const fs = options.sampleRate ?? FS;
  const ir = testing.decayingImpulse({ sampleRate: fs, durationSeconds: 3, rt60Seconds: options.rt60, seed: 6 });
  const rng = testing.createRng(12);
  const noise = options.noiseRms ?? 0.001;
  /** The signal as another device plays it: the same samples, at that device's slightly different rate. */
  function drifted(signal: Float32Array): Float32Array {
    const ratio = 1 + (options.driftPpm ?? 0) * 1e-6;
    if (ratio === 1) return signal;
    const out = new Float32Array(Math.floor(signal.length * ratio));
    for (let i = 0; i < out.length; i++) {
      const t = i / ratio;
      const k = Math.floor(t);
      const f = t - k;
      out[i] = (signal[k] ?? 0) * (1 - f) + (signal[k + 1] ?? 0) * f;
    }
    return out;
  }
  function record(signal: Float32Array, leadSeconds: number, tailSeconds: number): Float32Array {
    const played = drifted(signal);
    const wet = options.deaf ? new Float32Array(played.length) : convolveReal(played, ir);
    const lead = Math.round(leadSeconds * fs);
    const delay = Math.round((options.delaySeconds ?? 0.2) * fs);
    const out = new Float32Array(lead + delay + signal.length + Math.round(tailSeconds * fs));
    for (let i = 0; i < out.length; i++) out[i] = noise * testing.gaussian(rng);
    for (let i = 0; i < wet.length && lead + delay + i < out.length; i++) out[lead + delay + i] = (out[lead + delay + i] as number) + (wet[i] as number);
    for (const at of options.knocksAt ?? []) {
      // A hand bumping the phone: a loud, low swing that dies away in a few tenths of a second.
      for (let i = 0; i < fs * 0.4; i++) {
        const k = Math.round(at * fs) + i;
        if (k < out.length) out[k] = (out[k] as number) + 0.5 * Math.exp(-i / (fs * 0.1)) * Math.sin((2 * Math.PI * 9 * i) / fs);
      }
    }
    return out;
  }
  return {
    sampleRate: fs,
    playAndRecord: (signal, tail, onSeconds) => {
      for (let s = 0; s <= signal.length / fs; s += 5) onSeconds(s);
      return Promise.resolve(record(signal, 0.1, tail));
    },
    listenUntil: (isEnough, maxSeconds, onSeconds) => {
      const { signal } = options.file === "tone" ? toneFile(fs) : soundcheckSignal(fs);
      const full = record(signal, options.leadSilenceSeconds ?? 6.3, options.tailSeconds ?? 6);
      // The recording grows two seconds at a time until the flow says it has enough.
      for (let s = 2; s <= maxSeconds; s += 2) {
        onSeconds(s);
        const part = full.subarray(0, Math.min(full.length, s * fs));
        if (isEnough(part)) return Promise.resolve(part.slice());
        if (part.length === full.length) break;
      }
      return Promise.resolve(full.slice(0, Math.min(full.length, maxSeconds * fs)));
    },
  };
}

// The real sweep is ten seconds; at 16 kHz the same code needs a minute of simulated audio, which is fine.
describe("soundcheck played by the phone", () => {
  it("measures a synthetic room of known reverberation within 10%", async () => {
    const seen: SoundcheckProgress[] = [];
    const outcome = await runSelfPlayed(simulatedIo({ rt60: 1.1 }), measure, (p) => seen.push(p));
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(Math.abs((outcome.summary.rt60Seconds as number) - 1.1) / 1.1).toBeLessThan(0.1);
    expect(outcome.summary.reliable).toBe(true);
    expect(outcome.summary.passesHeard).toBe(3);
    // Progress names each pass in order and ends on working it out.
    const passes = [...new Set(seen.filter((p) => p.stage === "playing").map((p) => p.pass))];
    expect(passes).toEqual([1, 2, 3]);
    expect(seen[seen.length - 1]?.stage).toBe("working");
    expect(roomFindings(outcome.summary).find((f) => f.id === "echo")?.result).toMatch(/^Medium|^High/);
  }, 60000);

  it("tells the volunteer when the tone was not heard", async () => {
    const outcome = await runSelfPlayed(simulatedIo({ rt60: 0.8, deaf: true }), measure, () => {});
    expect(outcome.ok).toBe(false);
    if (!outcome.ok) {
      expect(outcome.reason).toBe("not-heard");
      expect(outcome.message).toMatch(/Turn the volume up/);
    }
  }, 60000);

  it("reports a playback failure in plain words", async () => {
    const io = simulatedIo({ rt60: 0.8 });
    const failing: SoundcheckIo = { ...io, playAndRecord: () => Promise.reject(new Error("audio busy")) };
    const outcome = await runSelfPlayed(failing, measure, () => {});
    expect(outcome).toEqual({ ok: false, reason: "failed", message: expect.stringMatching(/could not play/) });
  });

  it("reports a failed analysis as a failure, not as silence", async () => {
    const outcome = await runSelfPlayed(simulatedIo({ rt60: 0.8 }), () => Promise.reject(new Error("worker died")), () => {});
    expect(outcome.ok).toBe(false);
    if (!outcome.ok) expect(outcome.reason).toBe("failed");
  }, 60000);
});

describe("soundcheck played by another device", () => {
  it("waits for the tone, then measures the room", async () => {
    const outcome = await runListening(simulatedIo({ rt60: 0.7, leadSilenceSeconds: 9.1 }), measure, () => {});
    expect(outcome.ok).toBe(true);
    if (outcome.ok) expect(Math.abs((outcome.summary.rt60Seconds as number) - 0.7) / 0.7).toBeLessThan(0.1);
  }, 60000);

  // Daniel, 18 Dec 2026: no cable reaches the seats, so the tone plays from a laptop or phone at the desk.
  // That device's clock never quite matches this phone's, and nobody presses Play at a known moment.
  it("measures the room when the desk device's clock runs fast or slow and Play is pressed at any moment", async () => {
    for (const driftPpm of [-200, 200]) {
      const outcome = await runListening(simulatedIo({ rt60: 0.9, leadSilenceSeconds: 13.7, driftPpm }), measure, () => {});
      expect(outcome.ok).toBe(true);
      if (outcome.ok) {
        expect(Math.abs((outcome.summary.rt60Seconds as number) - 0.9) / 0.9).toBeLessThan(0.1);
        expect(outcome.summary.passesHeard).toBe(3);
      }
    }
  }, 120000);

  // Holding the phone is fine; a knock during one pass spoils that pass, so the other two decide.
  it("still measures the room when the phone is knocked during one pass", async () => {
    const outcome = await runListening(simulatedIo({ rt60: 0.9, leadSilenceSeconds: 6.3, knocksAt: [6.3 + 0.5 + 15 + 4] }), measure, () => {});
    expect(outcome.ok).toBe(true);
    if (outcome.ok) expect(Math.abs((outcome.summary.rt60Seconds as number) - 0.9) / 0.9).toBeLessThan(0.1);
  }, 60000);

  it("gives up with a plain message when no tone comes", async () => {
    const io = simulatedIo({ rt60: 0.7, deaf: true });
    const outcome = await runListening(io, measure, () => {}, 20);
    expect(outcome.ok).toBe(false);
  }, 60000);
});

describe("speech test after the passes", () => {
  // The desk plays the passes and then the speech test; the phone in the seats measures both.
  it("measures speech clarity at the seat and leaves the room result as it was", async () => {
    const outcome = await runListening(simulatedIo({ rt60: 1.0, leadSilenceSeconds: 5.1, sampleRate: 32000, file: "tone" }), measure, () => {});
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(Math.abs((outcome.summary.rt60Seconds as number) - 1.0) / 1.0).toBeLessThan(0.1);
    expect(outcome.speechClarity).not.toBeNull();
    // A decay of about a second with a direct path: fair to good speech.
    expect(outcome.speechClarity as number).toBeGreaterThan(0.45);
    expect(outcome.speechClarity as number).toBeLessThan(0.85);
  }, 180000);

  it("stops waiting soon after the passes when an older file without the test is played", async () => {
    let heardSeconds = 0;
    const io = simulatedIo({ rt60: 0.8, leadSilenceSeconds: 5.1, sampleRate: 32000, file: "passes", tailSeconds: 60 });
    const outcome = await runListening(io, measure, (p) => {
      if (p.stage === "listening") heardSeconds = Math.max(heardSeconds, p.fraction * 150);
    }, 150);
    expect(outcome.ok).toBe(true);
    if (outcome.ok) expect(outcome.speechClarity).toBeNull();
    // The passes end about 48 seconds in; the phone gives the test four seconds to start, then stops.
    expect(heardSeconds).toBeLessThan(56);
  }, 180000);

  it("makes the tone file with the test after the passes, and none below 24 kHz", () => {
    const at48 = toneFile(48000);
    expect(at48.clarityStartSeconds).toBeCloseTo(0.5 + 3 * 14 + 1, 5);
    expect(at48.signal.length / 48000).toBeCloseTo(0.5 + 3 * 14 + 1 + 18 + 4, 2);
    expect(toneFile(16000).clarityStartSeconds).toBeNull();
  });
});

describe("room record", () => {
  it("says what happened to the room check in plain words", async () => {
    expect(roomStatus(null)).toBe("No room check yet");
    expect(roomStatus(skippedRoom())).toBe("Room check skipped");
    const outcome = await runSelfPlayed(simulatedIo({ rt60: 0.9 }), measure, () => {});
    if (!outcome.ok) throw new Error("expected a result");
    expect(roomStatus(measuredRoom(outcome.summary))).toBe("Room checked");
    expect(roomStatus(measuredRoom({ ...outcome.summary, reliable: false }))).toBe("Room checked, results uncertain");
  }, 60000);
});

describe("the silence level of the room", () => {
  const sr = 24000;
  const quiet = (seconds: number, rms: number): Float32Array => Float32Array.from({ length: Math.round(seconds * sr) }, (_, i) => rms * Math.sqrt(2) * Math.sin((2 * Math.PI * 1000 * i) / sr));

  it("reads the A-weighted level of the stretch before the tone, to a known answer", () => {
    // A 1 kHz tone at rms 0.001 is -60 dBFS, and A-weighting is 0 dB at 1 kHz.
    const level = silenceLevelDbfs(quiet(2, 0.001), sr, 2 * sr);
    expect(level).not.toBeNull();
    expect(Math.abs((level as number) + 60)).toBeLessThan(0.5);
  });

  it("says nothing when too little silence came first", () => {
    expect(silenceLevelDbfs(quiet(1, 0.001), sr, Math.round(0.4 * sr))).toBeNull();
  });

  it("says nothing for digital silence, which is not a room", () => {
    expect(silenceLevelDbfs(new Float32Array(2 * sr), sr, 2 * sr)).toBeNull();
  });
});
