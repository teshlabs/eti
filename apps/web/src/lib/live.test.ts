import { describe, expect, it } from "vitest";
import type { AnalysisFrame } from "@eti/engine";
import {
  confidenceWord,
  doseFraction,
  earsNote,
  earsWord,
  feedbackView,
  guardNote,
  listeningLabel,
  loudnessWord,
  roomLevel,
} from "./live";

describe("listeningLabel", () => {
  it.each([
    [0, "Listening"],
    [59, "Listening"],
    [60, "Listening · 1 min"],
    [42 * 60 + 30, "Listening · 42 min"],
    [3600, "Listening · 1 h 0 min"],
    [3600 + 5 * 60, "Listening · 1 h 5 min"],
    [Number.NaN, "Listening"],
  ])("%s seconds", (s, text) => expect(listeningLabel(s)).toBe(text));
});

describe("confidence and guard", () => {
  it("maps the number to a word at the edges", () => {
    expect(confidenceWord(1)).toBe("High");
    expect(confidenceWord(0.8)).toBe("High");
    expect(confidenceWord(0.79)).toBe("Medium");
    expect(confidenceWord(0.5)).toBe("Medium");
    expect(confidenceWord(0.49)).toBe("Low");
  });
  it("names the first issue and says nothing when there is none", () => {
    expect(guardNote({ confidence: 1, issues: [], levelDbfs: -20 })).toBeNull();
    expect(guardNote({ confidence: 0.3, issues: ["clipping", "handling"], levelDbfs: -3 })).toMatch(/overloading/);
  });
});

describe("loudness words", () => {
  it.each([
    [30, "Quiet"],
    [49.9, "Quiet"],
    [50, "Comfortable"],
    [84.9, "Comfortable"],
    [85, "Loud"],
    [94.9, "Loud"],
    [95, "Too loud"],
  ])("%s dB(A)", (db, word) => expect(loudnessWord(db)).toBe(word));
});

describe("hearing dose", () => {
  it("is the whole limit at 85 dB(A) for 8 hours", () => {
    expect(doseFraction(85, 8 * 3600)).toBeCloseTo(1, 9);
  });
  it("halves the allowed time for every 3 dB", () => {
    expect(doseFraction(88, 4 * 3600)).toBeCloseTo(1, 9);
    expect(doseFraction(91, 2 * 3600)).toBeCloseTo(1, 9);
  });
  it("adds up linearly over time and is small when quiet", () => {
    expect(doseFraction(85, 2 * 3600)).toBeCloseTo(0.25, 9);
    expect(doseFraction(60, 3600)).toBeLessThan(0.01);
  });
  it("counts nothing for silence or no time", () => {
    expect(doseFraction(Number.NEGATIVE_INFINITY, 10)).toBe(0);
    expect(doseFraction(90, 0)).toBe(0);
    expect(doseFraction(Number.NaN, 10)).toBe(0);
  });
  it("words and note", () => {
    expect(earsWord(0.31)).toBe("Safe");
    expect(earsWord(0.7)).toBe("Getting close");
    expect(earsWord(1)).toBe("Over the limit");
    expect(earsNote(0.314)).toBe("31% of today's limit");
  });
});

describe("feedbackView", () => {
  const tone = (frequency: number) => ({ frequency, levelDb: -30, growthDbPerSecond: 8, ageSeconds: 1, state: "watching" as const });
  it("is clear with no tones", () => {
    expect(feedbackView({ timeSeconds: 1, status: "clear", tones: [] })).toEqual({ word: "Clear", fill: 0, needsAction: false });
  });
  it("names a watched tone without raising an alarm", () => {
    const v = feedbackView({ timeSeconds: 1, status: "watching", tones: [tone(2500)] });
    expect(v.word).toBe("Watch: 2.5 kHz");
    expect(v.needsAction).toBe(false);
  });
  it("calls a ring a ring, in Hz below 1 kHz", () => {
    const v = feedbackView({ timeSeconds: 1, status: "ringing", tones: [tone(630.4)] });
    expect(v).toEqual({ word: "Ringing at 630 Hz", fill: 1, needsAction: true });
    expect(feedbackView({ timeSeconds: 1, status: "ringing", tones: [tone(4000)] }).word).toBe("Ringing at 4 kHz");
  });
  it("does not invent a tone", () => {
    expect(feedbackView({ timeSeconds: 1, status: "ringing", tones: [] }).word).toBe("Clear");
  });
});

describe("roomLevel", () => {
  const frame = { level: { zSlowDbfs: -20, aSlowDbfs: -26.5, cSlowDbfs: -22 } } as AnalysisFrame;
  it("needs calibration to give dB", () => {
    expect(roomLevel(frame, null).splA).toBeNull();
    expect(roomLevel(frame, 98.5).splA).toBe(72);
  });
});
