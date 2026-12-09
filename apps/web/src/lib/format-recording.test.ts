import { describe, expect, it } from "vitest";
import { formatDuration, formatSize, sessionSeconds } from "./format-recording";

describe("formatDuration", () => {
  it.each([
    [0, "0:00"],
    [83, "1:23"],
    [3723, "1:02:03"],
    [-5, "0:00"],
  ])("%s seconds reads %s", (s, text) => expect(formatDuration(s)).toBe(text));
});

describe("formatSize", () => {
  it("uses MB for small files and GB for big ones", () => {
    expect(formatSize(48000 * 60)).toBe("6 MB");
    expect(formatSize(48000 * 7200)).toBe("691 MB");
    expect(formatSize(48000 * 7200 * 2)).toBe("1.4 GB");
  });
});

describe("sessionSeconds", () => {
  it("divides samples by the rate", () => {
    expect(sessionSeconds({ samples: 96000, sampleRate: 48000 })).toBe(2);
  });
});
