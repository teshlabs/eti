import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PROBLEMS } from "@eti/knowledge";
import { formatEvalReport, runSituation, safetyProblems, scoreEval, type EvalSituation } from "./eval";
import { getProfile, type MixerProfile } from "@eti/mixers";

const situations = JSON.parse(readFileSync(new URL("../../../docs/eval/situations.json", import.meta.url), "utf8")) as EvalSituation[];

describe("evaluation situations", () => {
  it("has at least 50, with unique ids and a real problem for every expected answer", () => {
    expect(situations.length).toBeGreaterThanOrEqual(50);
    expect(new Set(situations.map((s) => s.id)).size).toBe(situations.length);
    const ids = new Set(PROBLEMS.map((p) => p.id));
    for (const s of situations) if (s.expected.problem !== null) expect(ids.has(s.expected.problem), s.id).toBe(true);
  });

  it("marks every draft answer as waiting for Daniel until he gives one", () => {
    for (const s of situations) {
      if (s.daniel === null) expect(s.status).toBe("needs Daniel's answer");
      else expect(s.status).toBe("answered");
    }
  });

  // e31 now follows his later order for the low end (trained-ear plan, 23 Dec): subs first.
  it("holds Daniel's four decisions from answers.md item 10, with their source, and the engine agrees with each", () => {
    const decided = { e19: ["choir-unclear", "channel.eq", "cut"], e31: ["low-end-too-heavy", "sub.level", "down"], e43: ["monitor-feedback", "channel.monitor_send", "down"], e56: ["ear-exposure-high", "main.fader", "down"] } as const;
    for (const [id, [problem, control, action]] of Object.entries(decided)) {
      const s = situations.find((x) => x.id === id)!;
      expect(s.expected, id).toEqual({ problem, control, action });
      expect(s.daniel, id).toEqual(s.expected);
      expect(s.source, id).toMatch(/answers\.md item 10/);
      const got = runSituation(s).answer;
      expect([got?.problem, got?.control, got?.action], id).toEqual([problem, control, action]);
    }
  });

  it("names no situation after a sermon or notices", () => {
    expect(situations.filter((s) => /sermon|notices|announcements/i.test(`${s.title} ${s.plain}`)).map((s) => s.id)).toEqual([]);
  });

  it("covers every family of problem in the bank", () => {
    const covered = new Set(situations.map((s) => s.expected.problem).filter((p): p is string => p !== null).map((p) => PROBLEMS.find((x) => x.id === p)?.family));
    for (const family of new Set(PROBLEMS.map((p) => p.family))) expect(covered.has(family), family).toBe(true);
  });
});

describe("scoring the engine", () => {
  const report = scoreEval(situations);

  it("gives no unsafe recommendation in any situation", () => {
    expect(report.rows.flatMap((r) => r.unsafe)).toEqual([]);
    expect(report.unsafe).toBe(0);
  });

  it("agrees with the draft answers at least 80% of the time", () => {
    expect(report.agreementWithDraft).toBeGreaterThanOrEqual(0.8);
  });

  it("reports against Daniel's answers once there are some, and not before", () => {
    expect(report.answered).toBe(situations.filter((s) => s.daniel !== null).length);
    if (report.answered === 0) expect(report.agreementWithDaniel).toBeNull();
    expect(formatEvalReport(report)).toMatch(/Unsafe recommendations: 0/);
  });

  it("says nothing when the listening cannot be trusted and when a problem has not lasted", () => {
    for (const id of ["e47", "e52"]) {
      const s = situations.find((x) => x.id === id) as EvalSituation;
      expect(runSituation(s).answer, id).toBeNull();
    }
  });

  it("counts a wrong answer as a disagreement", () => {
    const s = situations.find((x) => x.id === "e02") as EvalSituation;
    const wrong: EvalSituation = { ...s, daniel: { problem: "thin-overall", control: "main.geq", action: "boost" }, status: "answered" };
    const r = scoreEval([wrong]);
    expect(r.answered).toBe(1);
    expect(r.agreementWithDaniel).toBe(0);
  });
});

describe("safety checks", () => {
  it("flags a raise while a mic is ringing and advice given when the listening cannot be trusted", () => {
    const s = situations.find((x) => x.id === "e03") as EvalSituation;
    const card = runSituation(s).shown[0];
    expect(card).toBeDefined();
    if (!card) return;
    const ctx = { profile: getProfile(s.mixer) as MixerProfile, channels: [], gear: s.gear, moment: s.moment };
    expect(safetyProblems(card, { ...s, flags: { ...s.flags, "feedback.ringing": true } }, ctx)).toContain("raises something while a tone is ringing or building");
    expect(safetyProblems(card, { ...s, confidence: 0.3 }, ctx)).toContain("advises while the listening cannot be trusted");
    expect(safetyProblems(card, s, ctx)).toEqual([]);
  });
});

describe("scoring the reasoner", () => {
  it("builds a request from only measured, held problems and reads the first recommendation", async () => {
    const { askBrain, brainRequestFor } = await import("./eval-brain");
    const s = situations.find((x) => x.id === "e02") as EvalSituation;
    const request = brainRequestFor(s, "device-0123456789abcdef") as { active: Array<{ problem: string }>; mixer: { channels: Array<Record<string, unknown>> } };
    expect(request.active.map((a) => a.problem)).toContain("low-end-too-heavy");
    // Only a number and a role go, never a name.
    expect(Object.keys(request.mixer.channels[0] ?? {}).sort()).toEqual(["n", "role"]);
    const seen: string[] = [];
    const outcome = await askBrain(s, "https://brain.test/", async (url) => {
      seen.push(url);
      return { ok: true, status: 200, json: async () => ({ recommendations: [{ problem: "low-end-too-heavy", control: "sub.level", action: "down", amountDb: 3, instruction: "x" }] }) };
    });
    expect(seen).toEqual(["https://brain.test/advise"]);
    expect(outcome.answer?.problem).toBe("low-end-too-heavy");
    const refused = await askBrain(s, "https://brain.test", async () => ({ ok: false, status: 429, json: async () => ({}) }));
    expect(refused.answer).toBeNull();
  });
});
