import { describe, expect, it } from "vitest";
import { dbToFill, freqPosition, levelFill, nextPeak, safetyZone, toneBars, toneWord } from "./meters";
import type { ZoneReading } from "./tone";

const zone = (name: ZoneReading["name"], deviationDb: number): ZoneReading => ({
  name,
  relativeDb: 0,
  targetDb: 0,
  deviationDb,
  status: Math.abs(deviationDb) <= 4 ? "good" : deviationDb > 0 ? "high" : "low",
});

describe("the level meter", () => {
  it("spans 40 to 110 dB(A), so 85 dB(A) sits just under two thirds of the way", () => {
    expect(dbToFill(40)).toBe(0);
    expect(dbToFill(110)).toBe(1);
    expect(dbToFill(85)).toBeCloseTo(45 / 70, 6);
    expect(dbToFill(20)).toBe(0);
    expect(dbToFill(130)).toBe(1);
  });
  it("uncalibrated, it shows the phone's own level from -80 dBFS to full scale", () => {
    expect(levelFill(null, -80)).toBe(0);
    expect(levelFill(null, -40)).toBeCloseTo(0.5, 6);
    expect(levelFill(null, 0)).toBe(1);
    expect(levelFill(null, null)).toBe(0);
  });
  it("calibrated, the dB(A) reading wins over the raw level", () => {
    expect(levelFill(75, -70)).toBeCloseTo(0.5, 6);
  });
  it("never lights a meter from a broken number", () => {
    expect(levelFill(Number.NaN, null)).toBe(0);
  });
  it("uses the same safety lines as the loudness words", () => {
    expect(safetyZone(84.9)).toBe("safe");
    expect(safetyZone(85)).toBe("loud");
    expect(safetyZone(94.9)).toBe("loud");
    expect(safetyZone(95)).toBe("danger");
  });
  it("holds a peak, lets it fall slowly, and never below the level", () => {
    expect(nextPeak(0.5, 0.8, 0.1)).toBe(0.8);
    expect(nextPeak(0.8, 0.2, 0.4)).toBeCloseTo(0.7, 6);
    expect(nextPeak(0.8, 0.75, 1)).toBe(0.75);
  });
});

describe("the feedback axis", () => {
  it("puts 100 Hz at the left, 10 kHz at the right and 1 kHz in the middle", () => {
    expect(freqPosition(100)).toBe(0);
    expect(freqPosition(10000)).toBe(1);
    expect(freqPosition(1000)).toBeCloseTo(0.5, 6);
    expect(freqPosition(50)).toBe(0);
    expect(freqPosition(0)).toBe(0);
  });
});

describe("the tone graph", () => {
  it("draws each zone up for too much and down for too little, capped at 12 dB", () => {
    const bars = toneBars([zone("Boom", 6), zone("Warmth", -3), zone("Body", 30)]);
    expect(bars.map((b) => b.reach)).toEqual([0.5, -0.25, 1]);
    expect(bars.map((b) => b.off)).toEqual([true, false, true]);
  });
  it("names the zone furthest off in the words the rest of the app uses", () => {
    expect(toneWord([zone("Boom", 2), zone("Warmth", -1), zone("Body", 0), zone("Clarity", 1), zone("Air", -2)])).toBe("Balanced");
    expect(toneWord([zone("Boom", 21.9), zone("Warmth", 11.9), zone("Clarity", -4.6)])).toBe("Heavy in the bass");
    expect(toneWord([zone("Boom", 1), zone("Clarity", -9)])).toBe("Dull");
    expect(toneWord([zone("Warmth", 7)])).toBe("Muddy");
  });
});
