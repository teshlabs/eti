import { describe, expect, it } from "vitest";
import { PHONE_BASS_LOSS_DB, TOLERANCE_DB, ZONES, kickWord, toneView } from "./tone";

// One-third-octave centres from 50 Hz to 16 kHz.
const centres = Array.from({ length: 27 }, (_, i) => 50 * Math.pow(2, i / 3));

/** What a phone reads in a seat that sits exactly on the target shape, per zone: its microphone hears less deep bass. */
function onTarget(offsets: Partial<Record<string, number>> = {}): number[] {
  return centres.map((fc) => {
    const zone = ZONES.find((z) => fc >= z.fromHz && fc < z.toHz);
    if (!zone) return -80;
    return -30 + zone.targetDb + (offsets[zone.name] ?? 0) - (zone.name === "Boom" ? PHONE_BASS_LOSS_DB : 0);
  });
}

describe("toneView", () => {
  it("reads the bass as the seat hears it, not as the phone's small microphone does", () => {
    // A phone that hears the bass exactly on target is in a seat that is heavy by the phone's own loss.
    const phoneOnTarget = centres.map((fc) => {
      const zone = ZONES.find((z) => fc >= z.fromHz && fc < z.toHz);
      return zone ? -30 + zone.targetDb : -80;
    });
    const boom = toneView(centres, phoneOnTarget)?.zones.find((z) => z.name === "Boom");
    expect(boom?.deviationDb).toBeCloseTo(PHONE_BASS_LOSS_DB, 6);
    expect(boom?.status).toBe("high");
  });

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

describe("tone targets by moment", () => {
  // The long-term average speech spectrum, men and women together (Byrne et al. 1994, Table II), as
  // third-octave band levels. A voice heard naturally reads like this.
  const LTASS: [number, number][] = [
    [63, 38.6], [80, 43.5], [100, 54.4], [125, 57.7], [160, 56.8], [200, 60.2], [250, 60.3], [315, 59.0], [400, 62.1], [500, 62.1], [630, 60.5], [800, 56.8],
    [1000, 53.7], [1250, 53.0], [1600, 52.0], [2000, 48.7], [2500, 48.1], [3150, 46.8], [4000, 45.6], [5000, 44.5], [6300, 44.3], [8000, 43.7], [10000, 43.4], [12500, 41.3], [16000, 40.7],
  ];
  const centres = LTASS.map(([f]) => f);
  // As a phone hears that voice: its small microphone hears the deep bass weaker than a listener does.
  const levels = LTASS.map(([f, l]) => (f >= 50 && f < 160 ? l - PHONE_BASS_LOSS_DB : l));

  it("hears a natural voice as right while someone speaks", () => {
    const view = toneView(centres, levels, "speaking");
    expect(view?.summary).toBeNull();
    for (const z of view?.zones ?? []) expect(Math.abs(z.deviationDb)).toBeLessThan(1);
  });

  it("would have called the same voice dull against the music shape", () => {
    const view = toneView(centres, levels, "worship");
    expect(view?.zones.find((z) => z.name === "Clarity")?.status).toBe("low");
  });

  it("never calls a voice thin in the deep bass, which a woman's voice hardly has", () => {
    const little = levels.map((l, i) => ((centres[i] as number) < 160 ? l - 16 : l));
    expect(toneView(centres, little, "prayer")?.zones.find((z) => z.name === "Boom")?.status).toBe("good");
    // Too much bass in a voice is still called.
    const heavy = levels.map((l, i) => ((centres[i] as number) < 160 ? l + 12 : l));
    expect(toneView(centres, heavy, "speaking")?.zones.find((z) => z.name === "Boom")?.status).toBe("high");
  });
});
