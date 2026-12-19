import { describe, expect, it } from "vitest";
import { measuredRoom, skippedRoom, type RoomRecord } from "./room-store";
import { clarityResult, clarityWords, savedClarity } from "./speech-clarity";

describe("speech clarity words", () => {
  it("names each band of the scale and marks the low ones", () => {
    expect(clarityWords(0.8)).toEqual({ word: "Excellent", flag: false });
    expect(clarityWords(0.6)).toEqual({ word: "Good", flag: false });
    expect(clarityWords(0.5)).toEqual({ word: "Fair", flag: false });
    expect(clarityWords(0.44)).toEqual({ word: "Poor", flag: true });
    expect(clarityWords(0.1)).toEqual({ word: "Bad", flag: true });
  });

  it("shows the index to two places after the word", () => {
    expect(clarityResult(0.6234)).toBe("Good, 0.62");
  });
});

describe("speech clarity kept with the room", () => {
  it("reads rooms saved before the speech test as having no figure", () => {
    // A record as stored before this change: no speechClarity field at all.
    const old = JSON.parse(JSON.stringify({ measuredAt: 1, skipped: false, summary: null, silenceDbfs: -60 })) as RoomRecord;
    expect(savedClarity(old)).toBeNull();
    expect(savedClarity(null)).toBeNull();
    expect(savedClarity(skippedRoom(1))).toBeNull();
  });

  it("keeps the figure through saving and loading", () => {
    const summary = { rt60Seconds: 1, bassBuildUp: null, ringRisks: [], bassBalanceDb: 0, brightnessDb: 0, reliable: true, passesHeard: 3, centres: [], levelsDb: [] };
    const record = measuredRoom(summary, 1, -60, 0.58);
    expect(savedClarity(JSON.parse(JSON.stringify(record)) as RoomRecord)).toBe(0.58);
    expect(savedClarity(measuredRoom(summary, 1, -60))).toBeNull();
  });
});
