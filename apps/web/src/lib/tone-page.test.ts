import { describe, expect, it } from "vitest";
import { qrPath } from "./qr";
import { TONE_PAGE_SHORT, TONE_PAGE_URL, toneProgress } from "./tone-page";

const layout = { leadSeconds: 0.5, sweepSeconds: 10, periodSeconds: 14, totalSeconds: 0.5 + 3 * 14 + 4 };

describe("tone page", () => {
  it("lives at a short address on the live site", () => {
    expect(TONE_PAGE_URL).toBe("https://eti.teshlabs.workers.dev/tone");
    expect(TONE_PAGE_SHORT).toBe("eti.teshlabs.workers.dev/tone");
  });

  it("names the pass that is sounding, and none in the gaps", () => {
    expect(toneProgress(0.2, layout).pass).toBeNull();
    expect(toneProgress(1, layout).pass).toBe(1);
    expect(toneProgress(0.5 + 12, layout).pass).toBeNull();
    expect(toneProgress(0.5 + 14 + 3, layout).pass).toBe(2);
    expect(toneProgress(0.5 + 28 + 9.9, layout).pass).toBe(3);
    expect(toneProgress(0.5 + 42 + 1, layout).pass).toBeNull();
  });

  it("ends when the file ends", () => {
    expect(toneProgress(layout.totalSeconds, layout)).toEqual({ pass: null, speechTest: false, fraction: 1, done: true });
    expect(toneProgress(layout.totalSeconds / 2, layout).fraction).toBeCloseTo(0.5, 5);
  });
});

describe("tone page speech test", () => {
  it("says when the speech test is playing, after the passes", () => {
    const withTest = { ...layout, speechTestStartSeconds: 43.5, totalSeconds: 43.5 + 18 + 4 };
    expect(toneProgress(30, withTest).speechTest).toBe(false);
    expect(toneProgress(44, withTest).speechTest).toBe(true);
    expect(toneProgress(44, withTest).pass).toBeNull();
    expect(toneProgress(44, layout).speechTest).toBe(false);
  });
});

describe("QR code", () => {
  it("draws the tone page address as a square code with its three corner squares", () => {
    const { size, path } = qrPath(TONE_PAGE_URL);
    // 37 characters fit in a version 3 code at medium correction: 29 modules a side.
    expect(size).toBe(29);
    // The top-left finder square is dark along its whole top edge.
    for (let col = 0; col < 7; col++) expect(path).toContain(`M${col} 0h1v1h-1z`);
    // The light ring inside it.
    expect(path).not.toContain("M1 1h1v1h-1z");
  });
});
