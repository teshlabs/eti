import { describe, expect, it } from "vitest";
import { versionString } from "./update-version";

describe("versionString", () => {
  it("pads single-digit month, day, hour and minute", () => {
    expect(versionString(new Date("2026-01-02T03:04:00.000Z"), "abcdef0123456")).toBe("202601020304-abcdef0");
  });

  it("uses UTC fields, not local time", () => {
    expect(versionString(new Date("2026-12-31T23:59:00.000Z"), "1234567")).toBe("202612312359-1234567");
  });

  it("keeps only the first seven characters of the sha", () => {
    expect(versionString(new Date("2026-06-15T12:00:00.000Z"), "abcdefgh999")).toBe("202606151200-abcdefg");
  });

  it("sorts newer dates after older ones as plain strings", () => {
    const earlier = versionString(new Date("2026-01-01T00:00:00.000Z"), "aaaaaaa");
    const later = versionString(new Date("2026-01-01T00:01:00.000Z"), "bbbbbbb");
    expect(earlier < later).toBe(true);
  });
});
