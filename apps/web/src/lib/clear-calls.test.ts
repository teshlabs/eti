import { describe, expect, it } from "vitest";
import type { BalanceReading } from "@eti/engine";
import { BUILTIN_CALL_GROUPS, CALL_GROUPS, clearCalls } from "./advisor";

const reading = (over: Partial<BalanceReading> = {}): BalanceReading => ({
  reference: "main-voice",
  relativeDb: { "main-voice": 0, keys: 4, bass: -14, kit: 6 },
  offDb: { keys: 5, bass: -4, kit: 7 },
  dominant: { group: "kit", overDb: 7 },
  confidence: 0.8,
  trusted: true,
  ...over,
});

describe("the balance calls Etí makes by default", () => {
  it("keeps only the keys and bass, the parts measured reliable", () => {
    expect(CALL_GROUPS).toEqual(["keys", "bass"]);
    const calls = clearCalls(reading(), "praise");
    expect(calls?.offDb.keys).toBe(5);
    expect(calls?.offDb.bass).toBe(-4);
    expect(calls?.offDb.kit).toBeNull();
    expect(Object.keys(calls?.relativeDb ?? {}).sort()).toEqual(["bass", "keys"]);
  });

  it("names the loudest of the kept parts as the one too loud, never a part it does not call", () => {
    expect(clearCalls(reading(), "worship")?.dominant).toEqual({ group: "keys", overDb: 5 });
    expect(clearCalls(reading({ offDb: { keys: 0, bass: -4, kit: 7 } }), "worship")?.dominant).toBeNull();
  });

  it("says nothing outside a song, or on a reading it cannot trust", () => {
    expect(clearCalls(reading(), "speaking")).toBeNull();
    expect(clearCalls(reading(), "choir")).toBeNull();
    expect(clearCalls(reading(), null)).toBeNull();
    expect(clearCalls(reading({ trusted: false, confidence: 0.4 }), "praise")).toBeNull();
    expect(clearCalls(null, "praise")).toBeNull();
  });

  it("lets no built-in part speak until it has passed its bar", () => {
    expect(BUILTIN_CALL_GROUPS).toEqual([]);
    const calls = clearCalls(reading(), "worship", BUILTIN_CALL_GROUPS);
    expect(calls?.dominant).toBeNull();
    expect(Object.values(calls?.offDb ?? {}).every((v) => v === null)).toBe(true);
  });
});

describe("the stage check in live advice", () => {
  it("sends a room too loud to the stage only when the stage check said so", async () => {
    const { stageDominant } = await import("./advisor");
    expect(stageDominant(null)).toBe(false);
    expect(stageDominant({ measuredAt: 0, skipped: false, summary: null })).toBe(false);
    expect(stageDominant({ measuredAt: 0, skipped: false, summary: null, stage: { paShare: 0.3, measuredAt: 0 } })).toBe(true);
    expect(stageDominant({ measuredAt: 0, skipped: false, summary: null, stage: { paShare: 0.6, measuredAt: 0 } })).toBe(false);
  });
});
