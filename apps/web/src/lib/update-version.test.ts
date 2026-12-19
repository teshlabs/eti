import { describe, expect, it } from "vitest";
import { isNewerVersion } from "./self-update";
import { versionString } from "./update-version";

describe("versionString", () => {
  it("pads single-digit month, day, hour and minute", () => {
    expect(versionString(new Date("2026-01-02T03:04:05.000Z"), "abcdef0123456")).toBe("20260102030405-abcdef0");
  });

  it("uses UTC fields, not local time", () => {
    expect(versionString(new Date("2026-12-31T23:59:59.000Z"), "1234567")).toBe("20261231235959-1234567");
  });

  it("keeps only the first seven characters of the sha", () => {
    expect(versionString(new Date("2026-06-15T12:00:00.000Z"), "abcdefgh999")).toBe("20260615120000-abcdefg");
  });

  it("sorts newer dates after older ones as plain strings", () => {
    const earlier = versionString(new Date("2026-01-01T00:00:00.000Z"), "aaaaaaa");
    const later = versionString(new Date("2026-01-01T00:01:00.000Z"), "bbbbbbb");
    expect(earlier < later).toBe(true);
  });

  // 19 Dec 2026: five merges in one minute all read 202612191120, so the last could not be told apart.
  it("orders two merges made within the same minute", () => {
    const first = versionString(new Date("2026-12-19T11:20:05.000Z"), "fb9165a");
    const last = versionString(new Date("2026-12-19T11:20:41.000Z"), "dd84e8b");
    expect(isNewerVersion(last, first)).toBe(true);
    expect(isNewerVersion(first, last)).toBe(false);
  });

  it("reads as newer than the old minute stamps to phones on the old code", () => {
    // The old twelve-digit stamp of the same minute, as phones installed it on 19 Dec.
    expect(isNewerVersion(versionString(new Date("2026-12-19T11:40:00.000Z"), "aaaaaaa"), "202612191120-fb9165a")).toBe(true);
    expect(isNewerVersion(versionString(new Date("2026-12-19T11:20:30.000Z"), "aaaaaaa"), "202612191120-fb9165a")).toBe(true);
  });
});
