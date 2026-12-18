import { IDBFactory } from "fake-indexeddb";
import { describe, expect, it } from "vitest";
import {
  clearCalibration,
  computeOffset,
  measureWindow,
  loadCalibration,
  measureSteadyLevel,
  offsetPlausible,
  parseReference,
  saveCalibration,
  toSpl,
  type CalibrationRecord,
} from "./calibration";
import { DB_NAME, openDb } from "./db";
import { createRecordingStore } from "./recordings";

const record: CalibrationRecord = { offsetDb: 98.5, referenceDb: 72, measuredDbfs: -26.5, reference: "Decibel X", createdAt: 1 };

describe("measureSteadyLevel", () => {
  const steady = (db: number, n = 100): number[] => Array.from({ length: n }, (_, i) => db + 0.2 * Math.sin(i));

  it("averages steady readings", () => {
    const r = measureSteadyLevel(steady(-30));
    expect(r.ok).toBe(true);
    expect(r.meanDb).toBeCloseTo(-30, 0);
  });
  it("averages energy, not decibels", () => {
    // Half the time at -20 and half at -30: the energy mean is -22.6, not -25.
    const r = measureSteadyLevel([...Array(50).fill(-20), ...Array(50).fill(-30)], { minCount: 10, minDb: -70, maxSpreadDb: 20 });
    expect(r.meanDb).toBeCloseTo(-22.6, 1);
  });
  it("refuses readings that wander", () => {
    expect(measureSteadyLevel([...steady(-30, 50), ...steady(-24, 50)]).reason).toBe("not-steady");
  });
  it("refuses a quiet room, too few readings, and ignores silence readings", () => {
    expect(measureSteadyLevel(steady(-90)).reason).toBe("too-quiet");
    expect(measureSteadyLevel(steady(-30, 10)).reason).toBe("too-few");
    expect(measureSteadyLevel([...steady(-30), Number.NEGATIVE_INFINITY]).ok).toBe(true);
  });
});

describe("reference reading", () => {
  it.each([
    ["72", 72, null],
    [" 71.5 ", 71.5, null],
    ["71,5", 71.5, null],
    ["abc", null, "not-a-number"],
    ["", null, "not-a-number"],
    ["-5", null, "not-a-number"],
    ["12", 12, "out-of-range"],
    ["200", 200, "out-of-range"],
  ])("%j", (text, value, problem) => {
    expect(parseReference(text)).toEqual({ value, problem });
  });
});

describe("offset", () => {
  it("is the reference minus what the phone measured", () => {
    expect(computeOffset(72, -26.5)).toBeCloseTo(98.5, 9);
  });
  it("is plausible for a phone and not for a slip", () => {
    expect(offsetPlausible(98.5)).toBe(true);
    expect(offsetPlausible(30)).toBe(false);
    expect(offsetPlausible(200)).toBe(false);
  });
  it("turns dBFS into dB SPL, or nothing without calibration or sound", () => {
    expect(toSpl(-26.5, 98.5)).toBe(72);
    expect(toSpl(-26.5, null)).toBeNull();
    expect(toSpl(Number.NEGATIVE_INFINITY, 98.5)).toBeNull();
  });
});

describe("calibration storage", () => {
  it("saves, loads and clears", async () => {
    const db = await openDb(new IDBFactory());
    expect(await loadCalibration(db)).toBeNull();
    await saveCalibration(db, record);
    expect(await loadCalibration(db)).toEqual(record);
    await saveCalibration(db, { ...record, offsetDb: 100 });
    expect((await loadCalibration(db))?.offsetDb).toBe(100);
    await clearCalibration(db);
    expect(await loadCalibration(db)).toBeNull();
  });

  it("upgrading from the recordings-only database keeps the recordings", async () => {
    const factory = new IDBFactory();
    // A phone that already has the version 1 database with a recording in it.
    await new Promise<void>((resolve, reject) => {
      const open = factory.open(DB_NAME, 1);
      open.onupgradeneeded = () => {
        open.result.createObjectStore("sessions", { keyPath: "id" });
        open.result.createObjectStore("chunks", { keyPath: ["sessionId", "index"] });
      };
      open.onsuccess = () => {
        const tx = open.result.transaction("sessions", "readwrite");
        tx.objectStore("sessions").put({ id: "old", startedAt: 1, label: "service", sampleRate: 48000, samples: 0, chunkCount: 0 });
        tx.oncomplete = () => {
          open.result.close();
          resolve();
        };
        tx.onerror = () => reject(tx.error);
      };
    });
    const db = await openDb(factory);
    expect((await createRecordingStore(db).list()).map((r) => r.id)).toEqual(["old"]);
    await saveCalibration(db, record);
    expect(await loadCalibration(db)).toEqual(record);
  });
});

describe("measureWindow", () => {
  it("settles, then measures, then finishes, counted from the first reading", () => {
    const phase = measureWindow(4, 10);
    expect(phase(0)).toBe("settle");
    expect(phase(3.9)).toBe("settle");
    expect(phase(4)).toBe("measure");
    expect(phase(13.9)).toBe("measure");
    expect(phase(14)).toBe("done");
  });

  it("still settles and measures when the microphone has been running for ten minutes", () => {
    // The bug: a capture borrowed from Live's service reports times from when Live started, so
    // counting from zero finished calibration on its first reading with nothing measured.
    const phase = measureWindow(4, 10);
    expect(phase(600)).toBe("settle");
    expect(phase(605)).toBe("measure");
    expect(phase(614)).toBe("done");
  });
});
