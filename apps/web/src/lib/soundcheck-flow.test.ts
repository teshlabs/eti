import { convolveReal, measureRoom, testing, type Sweep } from "@eti/dsp";
import { describe, expect, it } from "vitest";
import { roomFindings } from "@eti/engine";
import { measuredRoom, roomStatus, skippedRoom } from "./room-store";
import { runListening, silenceLevelDbfs, runSelfPlayed, soundcheckSignal, type Measure, type SoundcheckIo, type SoundcheckProgress } from "./soundcheck-flow";

// The real flow uses 48 kHz and a ten second sweep. A 16 kHz sample rate keeps the synthetic
// service fast while exercising the same code.
const FS = 16000;

const measure: Measure = (recordings, sweep: Sweep) => Promise.resolve(measureRoom(recordings, sweep));

/** A simulated room and phone: what the microphone records when a signal is played. */
function simulatedIo(options: { rt60: number; noiseRms?: number; delaySeconds?: number; leadSilenceSeconds?: number; deaf?: boolean }): SoundcheckIo {
  const ir = testing.decayingImpulse({ sampleRate: FS, durationSeconds: 3, rt60Seconds: options.rt60, seed: 6 });
  const rng = testing.createRng(12);
  const noise = options.noiseRms ?? 0.001;
  function record(signal: Float32Array, leadSeconds: number, tailSeconds: number): Float32Array {
    const wet = options.deaf ? new Float32Array(signal.length) : convolveReal(signal, ir);
    const lead = Math.round(leadSeconds * FS);
    const delay = Math.round((options.delaySeconds ?? 0.2) * FS);
    const out = new Float32Array(lead + delay + signal.length + Math.round(tailSeconds * FS));
    for (let i = 0; i < out.length; i++) out[i] = noise * testing.gaussian(rng);
    for (let i = 0; i < wet.length && lead + delay + i < out.length; i++) out[lead + delay + i] = (out[lead + delay + i] as number) + (wet[i] as number);
    return out;
  }
  return {
    sampleRate: FS,
    playAndRecord: (signal, tail, onSeconds) => {
      for (let s = 0; s <= signal.length / FS; s += 5) onSeconds(s);
      return Promise.resolve(record(signal, 0.1, tail));
    },
    listenUntil: (isEnough, maxSeconds, onSeconds) => {
      const { signal } = soundcheckSignal(FS);
      const full = record(signal, options.leadSilenceSeconds ?? 6.3, 6);
      // The recording grows two seconds at a time until the flow says it has enough.
      for (let s = 2; s <= maxSeconds; s += 2) {
        onSeconds(s);
        const part = full.subarray(0, Math.min(full.length, s * FS));
        if (isEnough(part)) return Promise.resolve(part.slice());
        if (part.length === full.length) break;
      }
      return Promise.resolve(full.slice(0, Math.min(full.length, maxSeconds * FS)));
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

  it("gives up with a plain message when no tone comes", async () => {
    const io = simulatedIo({ rt60: 0.7, deaf: true });
    const outcome = await runListening(io, measure, () => {}, 20);
    expect(outcome.ok).toBe(false);
  }, 60000);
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
