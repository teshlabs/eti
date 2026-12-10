import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import type { ServiceReport } from "@eti/engine";
import { openDb } from "./db";
import {
  MAX_ENTRIES,
  USAGE_FIELDS,
  buildUsageEntry,
  capturePath,
  clearUsage,
  loadUsage,
  recordUsage,
  sanitiseEntry,
  setUsageEnabled,
  shareUsage,
  usageEnabled,
  usageToText,
} from "./usage-log";

function report(over: Partial<ServiceReport> = {}): ServiceReport {
  return {
    startedAt: Date.UTC(2026, 11, 6, 9, 41, 12),
    durationSeconds: 5400,
    calibrated: true,
    headline: "A good service for Grace Chapel",
    summary: "Secret words about the church",
    stats: [],
    series: [],
    segments: [],
    loudest: { t: 10, db: 98 },
    loudestSentence: "",
    fixes: [
      { t: 10, what: "Turn the bass down", result: "Helped" },
      { t: 20, what: "Turn the vocal up", result: "No change" },
      { t: 30, what: "Cut 2 kHz", result: "Worse" },
      { t: 40, what: "Cut 2 kHz", result: "Not checked" },
    ],
    rings: [{ t: 5, hz: 2500 }],
    nextSunday: ["Tell Pastor Dan about the mic"],
    ears: { fraction: 0.4, word: "Safe", sentence: "" },
    inRangeShare: 0.8123,
    ...over,
  };
}

describe("buildUsageEntry", () => {
  it("keeps only the allowed numeric fields", () => {
    const entry = buildUsageEntry(report(), "app-raw");
    expect(Object.keys(entry).sort()).toEqual([...USAGE_FIELDS].sort());
  });

  it("counts fixes by what happened and rounds the time to a whole day", () => {
    const entry = buildUsageEntry(report(), "browser");
    expect(entry).toMatchObject({ fixesTried: 4, fixesHelped: 1, fixesNoChange: 1, fixesWorse: 1, rings: 1, durationMinutes: 90 });
    expect(entry.day).toBe(Date.UTC(2026, 11, 6));
    expect(entry.inRangeShare).toBe(0.81);
  });

  it("carries no words from the report", () => {
    const text = JSON.stringify(buildUsageEntry(report(), "browser"));
    for (const word of ["Grace", "Secret", "Pastor", "bass", "kHz"]) expect(text).not.toContain(word);
  });

  it("keeps a missing in-range share as null", () => {
    expect(buildUsageEntry(report({ inRangeShare: null }), "browser").inRangeShare).toBeNull();
  });
});

describe("capturePath", () => {
  it("says what kind of microphone path was in use", () => {
    expect(capturePath("browser", true)).toBe("browser");
    expect(capturePath("native", true)).toBe("app-raw");
    expect(capturePath("native", false)).toBe("app-processed");
    expect(capturePath("native", null)).toBe("app-unknown");
  });
});

describe("sanitiseEntry", () => {
  it("drops extra fields, including free text", () => {
    const dirty = { ...buildUsageEntry(report(), "browser"), churchName: "Grace Chapel", note: "hello" };
    const clean = sanitiseEntry(dirty);
    expect(clean).not.toBeNull();
    expect(Object.keys(clean as object).sort()).toEqual([...USAGE_FIELDS].sort());
  });

  it("rejects entries it cannot trust", () => {
    expect(sanitiseEntry(null)).toBeNull();
    expect(sanitiseEntry({ day: "yesterday", capture: "browser" })).toBeNull();
    expect(sanitiseEntry({ day: 1, capture: "somewhere else" })).toBeNull();
  });

  it("limits numbers to sensible ranges", () => {
    const e = sanitiseEntry({ day: 0, capture: "browser", inRangeShare: 5, rings: -3, fixesTried: 1e12 });
    expect(e).toMatchObject({ inRangeShare: 1, rings: 0, fixesTried: 100000 });
  });
});

describe("the stored log", () => {
  async function fresh(): Promise<IDBDatabase> {
    indexedDB.deleteDatabase("eti");
    return openDb();
  }

  it("is off by default and records nothing", async () => {
    const db = await fresh();
    expect(await usageEnabled(db)).toBe(false);
    expect(await recordUsage(db, report(), "browser")).toBe(false);
    expect(await loadUsage(db)).toEqual([]);
    db.close();
  });

  it("records a service once it is turned on", async () => {
    const db = await fresh();
    await setUsageEnabled(db, true);
    expect(await recordUsage(db, report(), "app-raw")).toBe(true);
    const entries = await loadUsage(db);
    expect(entries).toHaveLength(1);
    expect(entries[0]?.capture).toBe("app-raw");
    db.close();
  });

  it("forgets everything when turned off", async () => {
    const db = await fresh();
    await setUsageEnabled(db, true);
    await recordUsage(db, report(), "browser");
    await setUsageEnabled(db, false);
    expect(await loadUsage(db)).toEqual([]);
    expect(await recordUsage(db, report(), "browser")).toBe(false);
    db.close();
  });

  it("can be deleted without turning it off", async () => {
    const db = await fresh();
    await setUsageEnabled(db, true);
    await recordUsage(db, report(), "browser");
    await clearUsage(db);
    expect(await loadUsage(db)).toEqual([]);
    expect(await usageEnabled(db)).toBe(true);
    db.close();
  });

  it("keeps only the newest entries", async () => {
    const db = await fresh();
    await setUsageEnabled(db, true);
    for (let i = 0; i < MAX_ENTRIES + 3; i++) await recordUsage(db, report({ durationSeconds: 60 * (i + 1) }), "browser");
    const entries = await loadUsage(db);
    expect(entries).toHaveLength(MAX_ENTRIES);
    expect(entries.at(-1)?.durationMinutes).toBe(MAX_ENTRIES + 3);
    db.close();
  });
});

describe("shareUsage", () => {
  const entries = [buildUsageEntry(report(), "browser")];

  it("hands the numbers to the share sheet when there is one", async () => {
    let text = "";
    const result = await shareUsage(entries, {
      navigator: { share: async (d) => void (text = d.text ?? "") },
    });
    expect(result).toBe("shared");
    expect(text).toBe(usageToText(entries));
  });

  it("falls back to a download", async () => {
    let name = "";
    const result = await shareUsage(entries, { navigator: {}, download: (_b, n) => void (name = n) });
    expect(result).toBe("downloaded");
    expect(name).toBe("eti-numbers.json");
  });
});
