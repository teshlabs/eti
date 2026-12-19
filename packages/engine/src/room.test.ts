import { describe, expect, it } from "vitest";
import { createProcessingTest, analyseProcessingTest, createSweep, measureRoom, convolveReal, testing, type RoomMeasurement } from "@eti/dsp";
import { echoWord, reliabilityNote, roomFindings, summariseRoom } from "./room";
import { evaluatePhoneCheck } from "./phone-check";

const FS = 16000;
const sweep = createSweep({ sampleRate: FS, startHz: 40, endHz: 6000, durationSeconds: 3 });

function measure(ir: Float32Array, passes = 3): RoomMeasurement {
  const wet = convolveReal(sweep.signal, ir);
  const rec = new Float32Array(Math.round(0.4 * FS) + sweep.signal.length + Math.round(3.5 * FS));
  const rng = testing.createRng(8);
  for (let i = 0; i < rec.length; i++) rec[i] = 0.001 * testing.gaussian(rng);
  for (let i = 0; i < wet.length; i++) rec[i + Math.round(0.4 * FS)] = (rec[i + Math.round(0.4 * FS)] as number) + (wet[i] as number);
  const result = measureRoom(Array.from({ length: passes }, () => rec), sweep);
  if (!result) throw new Error("not heard");
  return result;
}

/** A room with one strong standing wave: a decaying sine added to a short noise tail. */
function roomWithMode(hz: number, rt60: number): Float32Array {
  const base = testing.decayingImpulse({ sampleRate: FS, durationSeconds: 3, rt60Seconds: rt60, seed: 3 });
  return Float32Array.from(base, (v, i) => v * 0.2 + (i > 0 ? 0.6 * Math.sin((2 * Math.PI * hz * i) / FS) * Math.pow(10, (-3 * i) / FS / rt60) : 0));
}

describe("room summary", () => {
  it("finds a bass mode near the pitch of the standing wave", () => {
    const summary = summariseRoom(measure(roomWithMode(100, 1.0)));
    expect(summary.bassBuildUp).not.toBeNull();
    expect(Math.abs((summary.bassBuildUp as { hz: number }).hz - 100)).toBeLessThan(25);
  });

  // The sweep response starts at 63 Hz, and room modes there are common. A peak on one of the two
  // lowest bands was skipped because the search needed two neighbours on each side.
  it("finds a bass build-up on the lowest bands of the response", () => {
    const base = measure(testing.decayingImpulse({ sampleRate: FS, durationSeconds: 3, rt60Seconds: 0.6, seed: 4 }));
    const centres = base.response.centres.slice();
    const levels = centres.map(() => 0);
    for (const index of [0, 1]) {
      const peaked = { ...base, response: { ...base.response, centres, levelsDb: levels.map((_, i) => (i === index ? 9 : 0)) } };
      const found = summariseRoom(peaked).bassBuildUp;
      expect(found, `peak on band ${index} at ${Math.round(centres[index] as number)} Hz`).not.toBeNull();
      expect(found?.hz).toBe(Math.round(centres[index] as number));
    }
  });

  it("finds no bass build-up and no ringing risk in an even room", () => {
    const even = testing.decayingImpulse({ sampleRate: FS, durationSeconds: 3, rt60Seconds: 0.6, seed: 4 });
    const summary = summariseRoom(measure(even));
    expect(summary.bassBuildUp).toBeNull();
    expect(summary.ringRisks).toEqual([]);
  });

  it("names the echo, bass and ringing findings in plain words", () => {
    const findings = roomFindings(summariseRoom(measure(roomWithMode(100, 1.6))));
    const echo = findings.find((f) => f.id === "echo")!;
    expect(echo.result.startsWith("High")).toBe(true);
    expect(echo.flag).toBe(true);
    expect(findings.find((f) => f.id === "bass")!.result).toMatch(/Hz/);
  });

  it("says nothing about echo when it could not be measured", () => {
    const summary = { ...summariseRoom(measure(testing.decayingImpulse({ sampleRate: FS, durationSeconds: 3, rt60Seconds: 0.6, seed: 4 }))), rt60Seconds: null };
    expect(roomFindings(summary).some((f) => f.id === "echo")).toBe(false);
  });

  it("grades echo", () => {
    expect(echoWord(0.4).flag).toBe(false);
    expect(echoWord(1.0).word).toBe("Medium, 1.0 s");
    expect(echoWord(1.4)).toEqual({ word: "High, 1.4 s", flag: true });
  });

  it("explains how far to trust the result", () => {
    const s = summariseRoom(measure(testing.decayingImpulse({ sampleRate: FS, durationSeconds: 3, rt60Seconds: 0.6, seed: 4 })));
    expect(reliabilityNote(s)).toBe("3 of 3 passes matched. Results are reliable.");
    expect(reliabilityNote({ ...s, reliable: false })).toMatch(/did not match/);
    expect(reliabilityNote({ ...s, reliable: false, passesHeard: 1 })).toMatch(/Only one pass/);
    expect(reliabilityNote({ ...s, passesHeard: 0 })).toMatch(/not heard/);
  });
});

describe("phone check", () => {
  const test = createProcessingTest(48000);
  const ok = { micWorking: true, captureProcessingOff: true, processingTest: null, guardIssues: [] as const };

  it("passes when everything is fine", () => {
    const result = evaluatePhoneCheck(ok);
    expect(result.passed).toBe(true);
    expect(result.items.map((i) => i.state)).toEqual(["pass", "pass", "pass", "pass"]);
    expect(result.confidencePenalty).toBe(0);
  });

  it("fails the mic check when nothing is heard", () => {
    const result = evaluatePhoneCheck({ ...ok, micWorking: false });
    expect(result.items[0]?.state).toBe("fail");
    expect(result.passed).toBe(false);
  });

  it("fails processing when the browser says it is on, or when the played test finds it", () => {
    expect(evaluatePhoneCheck({ ...ok, captureProcessingOff: false }).items[1]?.state).toBe("fail");
    const verdict = { ...analyseProcessingTest(new Float32Array(0), test), heard: true, gainRiding: true, clean: false };
    const result = evaluatePhoneCheck({ ...ok, processingTest: verdict });
    expect(result.items[1]?.state).toBe("fail");
    expect(result.items[1]?.detail).toMatch(/evening out/);
    expect(result.confidencePenalty).toBeGreaterThan(0.2);
  });

  it("is unsure, not failed, when the browser does not say", () => {
    const result = evaluatePhoneCheck({ ...ok, captureProcessingOff: null });
    expect(result.items[1]?.state).toBe("unknown");
    expect(result.passed).toBe(true);
    expect(result.confidencePenalty).toBeGreaterThan(0);
  });

  it("fails covered and knocked from what the guard heard", () => {
    expect(evaluatePhoneCheck({ ...ok, guardIssues: ["covered"] }).items[2]?.state).toBe("fail");
    expect(evaluatePhoneCheck({ ...ok, guardIssues: ["handling"] }).items[3]?.state).toBe("fail");
  });

  // Daniel, 18 Dec 2026: the phone's own speaker is dull in the treble, and the played test alone kept saying "covered".
  it("does not call the mic covered from the played test alone", () => {
    const verdict = { ...analyseProcessingTest(new Float32Array(0), test), heard: true, covered: true, midLossDb: 24, clean: false };
    const result = evaluatePhoneCheck({ ...ok, captureProcessingOff: null, processingTest: verdict });
    expect(result.items[2]?.state).toBe("pass");
    // Nothing else is wrong with the phone's processing, so that still reads as off.
    expect(result.items[1]?.state).toBe("pass");
    expect(result.passed).toBe(true);
    expect(result.numbers.find((n) => n.label.startsWith("5 kHz"))?.value).toMatch(/^24\.0 dB/);
  });

  it("says holding the phone is fine when it was knocked", () => {
    expect(evaluatePhoneCheck({ ...ok, guardIssues: ["handling"] }).items[3]?.detail).toMatch(/Holding the phone in your hand is fine/);
  });

  it("shows no numbers when the played test did not run", () => {
    expect(evaluatePhoneCheck(ok).numbers).toEqual([]);
  });

  it("caps the confidence penalty", () => {
    const result = evaluatePhoneCheck({ micWorking: true, captureProcessingOff: false, processingTest: null, guardIssues: ["covered", "handling"] });
    expect(result.confidencePenalty).toBeLessThanOrEqual(0.5);
  });
});
