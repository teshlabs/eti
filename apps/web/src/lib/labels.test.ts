import { IDBFactory } from "fake-indexeddb";
import { beforeEach, describe, expect, it } from "vitest";
import { openDb } from "./db";
import { clipName, createLabelStore, exportProblem, labelsToCsv, segmentCount, segmentPlan, type LabelRecord, type LabelStore } from "./labels";
import type { SessionRecord } from "./recordings";

const session: SessionRecord = { id: "s1", startedAt: new Date(2026, 11, 13, 10, 15).getTime(), label: "service", sampleRate: 48000, samples: 48000 * 95, chunkCount: 1 };
const label = (over: Partial<LabelRecord> = {}): LabelRecord => ({
  sessionId: "s1",
  segment: 0,
  moment: "praise",
  instruments: ["singing", "kit"],
  church: "church-a",
  consent: "CF-001",
  savedAt: 1,
  ...over,
});

describe("segments", () => {
  it("cuts a recording into 30 second parts, the last one shorter", () => {
    expect(segmentCount(session)).toBe(4);
    expect(segmentPlan(session, 0)).toMatchObject({ startSample: 0, endSample: 48000 * 30 });
    expect(segmentPlan(session, 3)).toMatchObject({ startSample: 48000 * 90, endSample: 48000 * 95 });
  });
  it("names clips after the recording and the segment", () => {
    expect(clipName(session, 2)).toBe("eti_2026-12-13_1015_service_s003.wav");
  });
});

describe("export", () => {
  it("refuses a label without consent or church", () => {
    expect(exportProblem(label({ consent: " " }))).toMatch(/consent/i);
    expect(exportProblem(label({ church: "" }))).toMatch(/church/i);
    expect(exportProblem(label())).toBeNull();
  });
  it("writes the table the training notebooks read, leaving out labels that cannot be exported", () => {
    const { csv, skipped } = labelsToCsv([label({ segment: 1, instruments: [] }), label(), label({ segment: 2, consent: "" })], [session]);
    expect(skipped).toBe(1);
    expect(csv.split("\n")).toEqual([
      "path,church,moment,instruments,consent",
      "eti_2026-12-13_1015_service_s001.wav,church-a,praise,singing|kit,CF-001",
      "eti_2026-12-13_1015_service_s002.wav,church-a,praise,,CF-001",
      "",
    ]);
  });
  it("quotes names with commas", () => {
    expect(labelsToCsv([label({ church: "St Mark, Yaba" })], [session]).csv).toContain('"St Mark, Yaba"');
  });
});

describe("label store", () => {
  let store: LabelStore;
  beforeEach(async () => {
    store = createLabelStore(await openDb(new IDBFactory()));
  });
  it("saves, reads back, lists by recording and clears", async () => {
    await store.put(label());
    await store.put(label({ segment: 1, moment: "speaking" }));
    await store.put(label({ sessionId: "other" }));
    expect((await store.get("s1", 1))?.moment).toBe("speaking");
    expect((await store.forSession("s1")).map((l) => l.segment)).toEqual([0, 1]);
    await store.clear("s1", 0);
    expect(await store.get("s1", 0)).toBeNull();
    expect(await store.all()).toHaveLength(2);
  });
  it("opens labels saved before the rework as speaking", async () => {
    // Written as the old page wrote them, then read through the store.
    await store.put(label({ segment: 0, moment: "sermon" as LabelRecord["moment"] }));
    await store.put(label({ segment: 1, moment: "announcements" as LabelRecord["moment"] }));
    expect((await store.get("s1", 0))?.moment).toBe("speaking");
    expect((await store.forSession("s1")).map((l) => l.moment)).toEqual(["speaking", "speaking"]);
    expect((await store.all()).every((l) => l.moment === "speaking")).toBe(true);
  });
  it("replaces a label for the same segment", async () => {
    await store.put(label());
    await store.put(label({ moment: "worship" }));
    expect((await store.forSession("s1"))).toHaveLength(1);
    expect((await store.get("s1", 0))?.moment).toBe("worship");
  });
  it("stores a label whose list came from a reactive proxy, as a screen hands it over", async () => {
    // A Svelte state array is a Proxy; IndexedDB cannot clone one. Saving a label from the screen failed on this.
    await store.put(label({ instruments: new Proxy(["kit"], {}) as unknown as LabelRecord["instruments"] }));
    expect((await store.get("s1", 0))?.instruments).toEqual(["kit"]);
  });
});
