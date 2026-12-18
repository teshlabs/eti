import { IDBFactory } from "fake-indexeddb";
import { beforeEach, describe, expect, it } from "vitest";
import { buildReport, createServiceLog } from "@eti/engine";
import { KEEP_SERVICES, RESUME_WINDOW_MS, clearSession, deleteService, lastSunday, listServices, loadService, loadSession, loadStaleSession, recentProblems, saveService, saveSession } from "./church-memory";
import { openDb } from "./db";

function service(startedAt: number, db = 76, ringHz: number | null = null) {
  const log = createServiceLog(startedAt);
  for (let t = 0; t < 120; t++) log.push({ t, splA: db, moment: "speaking", ringing: ringHz !== null && t === 60, ringHz, dose: 0.1, activeProblems: [] });
  const snapshot = log.snapshot();
  return { snapshot, report: buildReport(snapshot) };
}

let dbp: Promise<IDBDatabase>;
beforeEach(() => {
  dbp = openDb(new IDBFactory());
});

describe("church memory", () => {
  it("keeps finished services, newest first, with their reports", async () => {
    const db = await dbp;
    for (const [start, level] of [[1000, 76], [3000, 90], [2000, 76]] as const) {
      const s = service(start, level);
      await saveService(db, s.snapshot, s.report);
    }
    const list = await listServices(db);
    expect(list.map((x) => x.id)).toEqual([3000, 2000, 1000]);
    expect(list[0]?.headline).toBe("A loud service");
    expect((await loadService(db, 2000))?.report.stats[0]?.value).toBe("100%");
  });

  it("brings last Sunday's list forward", async () => {
    const db = await dbp;
    expect(await lastSunday(db)).toBeNull();
    const old = service(1000);
    await saveService(db, old.snapshot, old.report);
    const recent = service(2000, 76, 2500);
    await saveService(db, recent.snapshot, recent.report);
    const last = await lastSunday(db);
    expect(last?.startedAt).toBe(2000);
    expect(last?.notes[0]).toMatch(/near 2\.5 kHz/);
  });

  it("saving the same service twice keeps one", async () => {
    const db = await dbp;
    const s = service(1000);
    await saveService(db, s.snapshot, s.report);
    await saveService(db, s.snapshot, s.report);
    expect(await listServices(db)).toHaveLength(1);
  });

  it("drops the oldest beyond the limit", async () => {
    const db = await dbp;
    const s = service(0);
    for (let i = 1; i <= KEEP_SERVICES + 3; i++) await saveService(db, { ...s.snapshot, startedAt: i }, s.report);
    const list = await listServices(db);
    expect(list).toHaveLength(KEEP_SERVICES);
    expect(list[list.length - 1]?.id).toBe(4);
  });

  it("deletes one service", async () => {
    const db = await dbp;
    const s = service(1000);
    await saveService(db, s.snapshot, s.report);
    await deleteService(db, 1000);
    expect(await listServices(db)).toEqual([]);
  });
});

describe("the service in progress", () => {
  it("saves, loads and clears the session", async () => {
    const db = await dbp;
    const s = service(1000);
    await saveSession(db, s.snapshot, 50_000);
    const back = await loadSession(db, 60_000);
    expect(back?.snapshot.startedAt).toBe(1000);
    expect(back?.snapshot.measuredSeconds).toBeCloseTo(s.snapshot.measuredSeconds, 5);
    await clearSession(db);
    expect(await loadSession(db, 60_000)).toBeNull();
  });

  it("offers a recent session to resume and a stale one to be finished, never both", async () => {
    const db = await dbp;
    const s = service(1000);
    await saveSession(db, s.snapshot, 0);
    expect(await loadSession(db, RESUME_WINDOW_MS - 1)).not.toBeNull();
    expect(await loadStaleSession(db, RESUME_WINDOW_MS - 1)).toBeNull();
    expect(await loadSession(db, RESUME_WINDOW_MS + 1)).toBeNull();
    expect(await loadStaleSession(db, RESUME_WINDOW_MS + 1)).not.toBeNull();
  });

  it("ignores a saved session in a shape this version does not know", async () => {
    const db = await dbp;
    const { saveSetting } = await import("./settings");
    await saveSetting(db, "current-service", { snapshot: { version: 99 }, savedAt: 0 });
    expect(await loadSession(db, 1)).toBeNull();
  });
});

describe("services belong to a setup", () => {
  it("lists and carries forward only the services of the setup asked for", async () => {
    const db = await dbp;
    const a = service(1000);
    const b = service(2000, 76, 2500);
    await saveService(db, a.snapshot, a.report, "s-main");
    await saveService(db, b.snapshot, b.report, "s-youth");
    expect((await listServices(db, "s-main")).map((x) => x.id)).toEqual([1000]);
    expect((await listServices(db, "s-youth")).map((x) => x.id)).toEqual([2000]);
    expect((await lastSunday(db, "s-main"))?.startedAt).toBe(1000);
    expect(await lastSunday(db, "s-none")).toBeNull();
  });

  it("keeps the history limit for each setup separately", async () => {
    const db = await dbp;
    for (let i = 0; i < KEEP_SERVICES + 3; i++) {
      const s = service(10_000 + i);
      await saveService(db, s.snapshot, s.report, "s-busy");
    }
    const quiet = service(5);
    await saveService(db, quiet.snapshot, quiet.report, "s-quiet");
    expect(await listServices(db, "s-busy")).toHaveLength(KEEP_SERVICES);
    expect(await listServices(db, "s-quiet")).toHaveLength(1);
  });

  it("remembers which setup a running service belongs to", async () => {
    const db = await dbp;
    const s = service(100);
    await saveSession(db, s.snapshot, 1000, "s-main");
    expect((await loadSession(db, 1500))?.setupId).toBe("s-main");
  });

  it("hands the room note the problem tallies of recent services, newest first, for one setup only", async () => {
    const db = await dbp;
    for (const start of [1000, 3000, 2000]) {
      const s = service(start, 76, start === 3000 ? 2500 : null);
      await saveService(db, s.snapshot, s.report, "s-main");
    }
    const other = service(4000);
    await saveService(db, other.snapshot, other.report, "s-other");
    const recent = await recentProblems(db, "s-main", 2);
    expect(recent).toHaveLength(2);
    expect(recent[0]?.rings.map((r) => r.hz)).toEqual([2500]);
    expect(recent[0]?.durationSeconds).toBe(service(3000).snapshot.durationSeconds);
    expect(recent[1]?.rings).toEqual([]);
  });
});

