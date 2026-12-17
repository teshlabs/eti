import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import { openDb } from "./db";
import { MAX_WRONG, WRONG_FIELDS, WRONG_REASONS, buildWrongEntry, clearWrong, loadWrong, recordWrong, sanitiseWrong, shareWrong, wrongSummary, wrongToText, type WrongEntry } from "./wrong-log";

const entry = (over: Partial<Parameters<typeof buildWrongEntry>[0]> = {}): WrongEntry =>
  buildWrongEntry({ nowMs: Date.UTC(2026, 11, 20, 9, 41, 37), serviceSeconds: 612.4, problemId: "muddy-low-mids", advice: "On the bass channel, cut 250 Hz by 3 dB.", reason: "not-heard", moment: "praise", profileId: "behringer-xr18", ...over });

describe("the That's wrong log", () => {
  it("keeps only the listed fields, to the minute", () => {
    const e = entry();
    expect(Object.keys(e).sort()).toEqual([...WRONG_FIELDS].sort());
    expect(e.at).toBe(Date.UTC(2026, 11, 20, 9, 41));
    expect(e.serviceSeconds).toBe(612);
  });

  it("drops fields that are not on the list and rejects unknown reasons", () => {
    const raw = { ...entry(), church: "Grace Chapel", note: "typed words" };
    const clean = sanitiseWrong(raw);
    expect(clean && Object.keys(clean).sort()).toEqual([...WRONG_FIELDS].sort());
    expect(sanitiseWrong({ ...entry(), reason: "because" })).toBeNull();
    expect(sanitiseWrong({ ...entry(), problemId: "a name with spaces" })).toBeNull();
    expect(sanitiseWrong(null)).toBeNull();
  });

  it("every reason has words", () => {
    expect(WRONG_REASONS.length).toBe(5);
    for (const r of WRONG_REASONS) expect(r.label.length).toBeGreaterThan(5);
  });

  it("stores, caps and clears on the phone", async () => {
    const db = await openDb();
    await clearWrong(db);
    expect(await loadWrong(db)).toEqual([]);
    for (let i = 0; i < MAX_WRONG + 5; i += 1) await recordWrong(db, entry({ serviceSeconds: i }));
    const kept = await loadWrong(db);
    expect(kept.length).toBe(MAX_WRONG);
    expect(kept[0]!.serviceSeconds).toBe(5);
    await clearWrong(db);
    expect(await loadWrong(db)).toEqual([]);
    db.close();
  });

  it("sums each problem by reason, most-called first", () => {
    const rows = wrongSummary([entry(), entry({ reason: "cannot" }), entry({ problemId: "harsh-highs" })]);
    expect(rows[0]).toEqual({ problemId: "muddy-low-mids", count: 2, reasons: { "not-heard": 1, cannot: 1 } });
    expect(rows[1]!.problemId).toBe("harsh-highs");
    expect(JSON.parse(wrongToText([entry()])).kind).toBe("eti-thats-wrong");
  });

  it("shares, then copies, then downloads", async () => {
    const shared: string[] = [];
    expect(await shareWrong([entry()], { navigator: { share: async (d: ShareData) => void shared.push(d.text ?? "") } as unknown as Navigator })).toBe("shared");
    expect(shared[0]).toContain("muddy-low-mids");
    let copied = "";
    expect(await shareWrong([entry()], { navigator: { clipboard: { writeText: async (t: string) => void (copied = t) } } as unknown as Navigator })).toBe("copied");
    expect(copied).toContain("eti-thats-wrong");
    let saved = "";
    expect(await shareWrong([entry()], { navigator: {} as Navigator, download: (_b, name) => void (saved = name) })).toBe("downloaded");
    expect(saved).toBe("eti-thats-wrong.json");
  });
});
