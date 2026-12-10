import { describe, expect, it } from "vitest";
import { MOMENTS } from "@eti/ml";
import { MOMENT_LOUDNESS, SAFETY_CEILING_DB, loudnessForMoment } from "./targets";

describe("loudness for the moment", () => {
  it("is right at the same level for praise and too loud for speaking", () => {
    expect(loudnessForMoment("praise", 88)).toBe("just-right");
    expect(loudnessForMoment("speaking", 88)).toBe("too-loud");
  });
  it("is too quiet for praise at a speaking level", () => {
    expect(loudnessForMoment("praise", 72)).toBe("too-quiet");
    expect(loudnessForMoment("speaking", 72)).toBe("just-right");
  });
  it("is too loud above the safety ceiling in every moment", () => {
    for (const m of MOMENTS) expect(loudnessForMoment(m, SAFETY_CEILING_DB + 1)).toBe("too-loud");
  });
  it("never calls a quiet room too quiet", () => {
    expect(loudnessForMoment("silence-crowd", 30)).toBe("just-right");
  });
  it("has a range for every moment, low under high", () => {
    for (const m of MOMENTS) expect(MOMENT_LOUDNESS[m].low).toBeLessThan(MOMENT_LOUDNESS[m].high);
  });
  it("does not judge before a moment is known beyond the ceiling", () => {
    expect(loudnessForMoment(null, 60)).toBe("just-right");
  });
});
