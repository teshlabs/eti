import { describe, expect, it } from "vitest";
import { TOLERANCE_DB, ZONES, kickWord, toneView } from "./tone";

// One-third-octave centres from 50 Hz to 16 kHz.
const centres = Array.from({ length: 27 }, (_, i) => 50 * Math.pow(2, i / 3));

/** Levels that sit exactly on the target shape, per zone. */
function onTarget(offsets: Partial<Record<string, number>> = {}): number[] {
  return centres.map((fc) => {
    const zone = ZONES.find((z) => fc >= z.fromHz && fc < z.toHz);
    if (!zone) return -80;
    return -30 + zone.targetDb + (offsets[zone.name] ?? 0);
  });
}

describe("toneView", () => {
  it("calls a balanced room fine", () => {
    const view = toneView(centres, onTarget());
    expect(view?.summary).toBeNull();
    expect(view?.zones.map((z) => z.status)).toEqual(["good", "good", "good", "good", "good"]);
  });

  it("is independent of overall level", () => {
    const quiet = onTarget().map((v) => v - 25);
    expect(toneView(centres, quiet)?.summary).toBeNull();
  });

  it("finds too much bass", () => {
    const view = toneView(centres, onTarget({ Boom: 9 }));
    expect(view?.worst).toBe("Boom");
    expect(view?.summary).toBe("Heavy in the bass");
  });

  it("finds missing treble", () => {
    const view = toneView(centres, onTarget({ Air: -12 }));
    expect(view?.worst).toBe("Air");
    expect(view?.summary).toMatch(/Dark/);
  });

  it("reports the largest problem when several exist", () => {
    const view = toneView(centres, onTarget({ Warmth: 8, Air: -14 }));
    expect(view?.zones.filter((z) => z.status !== "good").map((z) => z.name)).toEqual(["Warmth", "Air"]);
    expect(view?.worst).toBe("Air");
  });

  it("tolerates a deviation inside the tolerance", () => {
    expect(toneView(centres, onTarget({ Boom: TOLERANCE_DB - 0.5 }))?.summary).toBeNull();
  });

  it("gives nothing without the middle of the spectrum, or in silence", () => {
    expect(toneView(centres, centres.map(() => Number.NEGATIVE_INFINITY))).toBeNull();
    const noMiddle = onTarget().map((v, i) => ((centres[i] as number) >= 400 && (centres[i] as number) < 5000 ? Number.NEGATIVE_INFINITY : v));
    expect(toneView(centres, noMiddle)).toBeNull();
  });

  it("treats a zone with no energy as very low", () => {
    const noAir = onTarget().map((v, i) => ((centres[i] as number) >= 5000 ? Number.NEGATIVE_INFINITY : v));
    const view = toneView(centres, noAir);
    expect(view?.zones[4]?.status).toBe("low");
  });
});

describe("kickWord", () => {
  it("needs a kick before judging", () => {
    expect(kickWord(20, 0)).toBe("No kick yet");
  });
  it("separates punchy from soft at 6 dB", () => {
    expect(kickWord(6, 3)).toBe("Punchy");
    expect(kickWord(5.9, 3)).toBe("Soft");
  });
});
