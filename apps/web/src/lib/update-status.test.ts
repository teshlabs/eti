import { describe, expect, it } from "vitest";
import { describeLastChecked, describeOutcome, readLastChecked, shouldCheckOnResume, writeLastChecked } from "./update-status";

function fakeStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
  };
}

describe("last-checked persistence", () => {
  it("is null until something is written", () => {
    expect(readLastChecked(fakeStorage())).toBeNull();
  });
  it("round-trips a timestamp", () => {
    const s = fakeStorage();
    writeLastChecked(s, "2026-01-01T00:00:00.000Z");
    expect(readLastChecked(s)).toBe("2026-01-01T00:00:00.000Z");
  });
  it("reads as null when storage throws", () => {
    const blocked = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => undefined,
    };
    expect(readLastChecked(blocked)).toBeNull();
  });
  it("never throws when storage refuses to write", () => {
    const blocked = {
      getItem: () => null,
      setItem: () => {
        throw new Error("blocked");
      },
    };
    expect(() => writeLastChecked(blocked, "2026-01-01T00:00:00.000Z")).not.toThrow();
  });
});

describe("describeLastChecked", () => {
  const now = new Date("2026-01-01T12:00:00.000Z");
  it("says Never with no timestamp", () => {
    expect(describeLastChecked(null, now)).toBe("Never");
  });
  it("says Just now for under a minute", () => {
    expect(describeLastChecked("2026-01-01T11:59:40.000Z", now)).toBe("Just now");
  });
  it("counts minutes, then hours, then days", () => {
    expect(describeLastChecked("2026-01-01T11:50:00.000Z", now)).toBe("10 minutes ago");
    expect(describeLastChecked("2026-01-01T09:00:00.000Z", now)).toBe("3 hours ago");
    expect(describeLastChecked("2025-12-30T12:00:00.000Z", now)).toBe("2 days ago");
  });
});

describe("describeOutcome", () => {
  it("has a plain sentence for every outcome", () => {
    expect(describeOutcome({ outcome: "deferred-listening" })).toMatch(/listened to/);
    expect(describeOutcome({ outcome: "untrusted-origin" })).toMatch(/trusted/);
    expect(describeOutcome({ outcome: "check-failed", reason: "x" })).toMatch(/could not check/i);
    expect(describeOutcome({ outcome: "up-to-date", version: "1" })).toBe("Up to date");
    expect(describeOutcome({ outcome: "needs-native-update", minNativeVersion: "2.0.0", version: "1" })).toMatch(/2\.0\.0/);
    expect(describeOutcome({ outcome: "download-failed", reason: "x" })).toMatch(/could not be downloaded/);
    expect(describeOutcome({ outcome: "update-queued", version: "1" })).toMatch(/next time/);
  });
});

describe("shouldCheckOnResume", () => {
  const now = new Date("2026-12-18T09:00:00Z");
  it("checks when it never has", () => {
    expect(shouldCheckOnResume(null, now)).toBe(true);
    expect(shouldCheckOnResume("not a date", now)).toBe(true);
  });
  it("waits out the gap after a recent check", () => {
    expect(shouldCheckOnResume("2026-12-18T08:58:00Z", now)).toBe(false);
  });
  it("checks again once the gap has passed", () => {
    expect(shouldCheckOnResume("2026-12-18T08:55:00Z", now)).toBe(true);
    expect(shouldCheckOnResume("2026-12-11T09:00:00Z", now)).toBe(true);
  });
});
